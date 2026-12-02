import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

// The project browser prototype keeps the editor choice fixed by the file format: .projectspace and documents open in Frontier,
// .assembly and .sketch open in SolidArc. This checks the library, the cards, the reader and the inspector all say the same thing, and
// that the Project settings sheet no longer overflows when it is scaled down to fit a narrower window.
const Folder = path.dirname(fileURLToPath(import.meta.url));
const Root = path.resolve(Folder, '../..');
const Port = Number(process.env.PROJECT_BROWSER_PORT || 8781);
const Url = `http://127.0.0.1:${Port}/`;
const Server = spawn('python3', ['-m', 'http.server', String(Port), '--bind', '127.0.0.1', '--directory', path.join(Root, 'Experimental/Project browser')], { stdio: 'ignore' });
const Stop = () => { try { Server.kill('SIGTERM'); } catch {} };
process.on('exit', Stop);

await new Promise(Resolve => setTimeout(Resolve, 700));
const Browser = await chromium.launch({ executablePath: process.env.FRONTIER_BROWSER_EXECUTABLE || '/tmp/chromium', args: ['--no-sandbox'] });
const Page = await Browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
const Errors = [];
Page.on('pageerror', Error => Errors.push(Error.message));
Page.on('console', Message => { if (Message.type() === 'error') Errors.push(Message.text()); });
const OpenButton = () => Page.evaluate(() => { const Button = document.querySelector('#OpenEditor'); return Button && { Label: Button.innerText.replace(/\s+/g, ' ').trim(), Application: Button.dataset.application }; });
const FormState = () => Page.evaluate(() =>
{
    const Paper = document.querySelector('#PaperPage');
    const Box = Paper.getBoundingClientRect();
    const Spilling = [...Paper.querySelectorAll('input, select, textarea, button')]
        .filter(Node => !Node.hidden && Node.type !== 'file')
        .filter(Node => { const Field = Node.getBoundingClientRect(); return Field.right > Box.right + .5 || Field.left < Box.left - .5; })
        .map(Node => Node.dataset.path || Node.id || Node.tagName.toLowerCase());
    // Labels in one column share a width; the service cards inset their rows, so the widths are compared as a span rather than as a set.
    const Labels = [...Paper.querySelectorAll('.form-row > label')].map(Node => Math.round(Node.getBoundingClientRect().width));
    return { Tight: Paper.classList.contains('is-tight'), Width: Math.round(Box.width), Spilling, Labels: [...new Set(Labels)], LabelSpan: Math.max(...Labels) - Math.min(...Labels) };
});
try
{
    await Page.goto(Url, { waitUntil: 'load' });
    await Page.evaluate(() => localStorage.clear());
    await Page.reload({ waitUntil: 'load' });
    await Page.waitForTimeout(900);

    // Library: each format is bound to one editor; there is no per-format switch left to click.
    const Formats = await Page.evaluate(() => [...document.querySelectorAll('#LibraryOpenWith .ow-format')].map(Row => [Row.querySelector('.ow-format-name').innerText.trim(), Row.querySelector('.ow-owner').dataset.owner]));
    assert.deepEqual(Formats, [['Projects', 'frontier'], ['CAD', 'solidarc']], 'formats card lists the owner of each format');
    assert.equal(await Page.locator('#LibraryOpenWith button[data-application]').count(), 0, 'the library offers no open-with switch');
    assert.equal(await Page.locator('#LibraryOpenWith').getByText(/Fixed by the file format/).count(), 1);

    // A .projectspace card can only open Frontier; a .assembly or .sketch card only SolidArc. The workspace ships more than one
    // sample so each format and each thumbnail rule can be seen.
    const ProjectCards = await Page.evaluate(() => [...document.querySelectorAll('.file-card')].map(Card => ({
        Title: Card.querySelector('.card-title').innerText.replace(/\s+/g, ' ').trim(),
        Extension: Card.querySelector('.card-title .extension').textContent,
        Application: Card.querySelector('.card-open button').dataset.launch,
        Copy: Card.querySelector('.card-open button').innerText.trim() })));
    assert(ProjectCards.length >= 5, `the workspace lists the sample documents (${ProjectCards.length})`);
    assert.equal(ProjectCards[0].Title, 'Default Project .projectspace', 'the default project leads the list');
    assert(ProjectCards.every(Card => Card.Application === (['.projectspace', '.assembly', '.sketch', '.geometry'].includes(Card.Extension) ? (Card.Extension === '.projectspace' ? 'frontier' : 'solidarc') : null)), 'every card opens the editor that owns its extension');
    assert(ProjectCards.every(Card => Card.Copy === `Open in ${Card.Application === 'frontier' ? 'Frontier' : 'SolidArc'}`), 'each card names its editor');

    // Thumbnails follow the format: CAD prints contours, a project shows a render or the image icon.
    const Thumbnails = await Page.evaluate(() => [...document.querySelectorAll('.file-card')].map(Card => ({
        Title: Card.querySelector('.card-title button').textContent,
        Extension: Card.querySelector('.card-title .extension').textContent,
        Rendered: !!Card.querySelector('.thumb-art img, .rendered-thumbnail img'),
        Contours: !!Card.querySelector('.rendered-thumbnail[data-channel="5"]'),
        Placeholder: !!Card.querySelector('.thumb-art.thumb-missing svg use[href="#image"]'),
        Pending: !!Card.querySelector('.render-pending') })));
    assert(Thumbnails.filter(Card => ['.assembly', '.sketch'].includes(Card.Extension)).every(Card => Card.Contours && Card.Rendered), 'a CAD card is drawn with CAD contours');
    assert(Thumbnails.filter(Card => Card.Extension === '.projectspace').every(Card => Card.Rendered ? !Card.Contours : Card.Placeholder), 'a project card shows a thumbnail, or the image icon when it has none');
    assert(Thumbnails.every(Card => Card.Rendered || Card.Placeholder), 'no card is left with an empty frame');

    await Page.locator('.card-preview').first().click();
    await Page.waitForTimeout(1100);
    assert.deepEqual(await OpenButton(), { Label: 'Open in Frontier', Application: 'frontier' }, 'the reader opens a project in Frontier');
    assert.equal(await Page.getByRole('button', { name: 'Choose the editor' }).count(), 0, 'the reader has no editor switch');

    // A local .sketch is judged by its own extension and hands off to SolidArc.
    await Page.getByRole('button', { name: 'Back to files' }).click();
    await Page.waitForTimeout(300);
    await Page.locator('#FilePicker').setInputFiles({ name: 'Housing.sketch', mimeType: 'application/octet-stream', buffer: Buffer.from('sketch') });
    await Page.waitForTimeout(500);
    await Page.getByRole('button', { name: 'Back to files' }).click();
    await Page.waitForTimeout(300);
    const SketchCard = await Page.evaluate(() => { const Card = [...document.querySelectorAll('.file-card')].find(Node => Node.innerText.includes('.sketch')); return Card && { Application: Card.querySelector('.card-open button').dataset.launch, Copy: Card.querySelector('.card-open button').innerText.trim() }; });
    assert.deepEqual(SketchCard, { Application: 'solidarc', Copy: 'Open in SolidArc' }, 'a sketch card opens in SolidArc only');
    // The file just attached is the first card, ahead of the sample sketch of the same name.
    await Page.locator('.file-card').first().locator('.card-title button').click();
    await Page.waitForTimeout(800);
    assert.deepEqual(await OpenButton(), { Label: 'Open in SolidArc', Application: 'solidarc' }, 'the reader opens a sketch in SolidArc');

    // The overview page is the project's cover: one A4 sheet, with the cover plate, contents, files, build and history.
    const SketchBinding = await Page.locator('.ow-binding').innerText();
    await Page.getByRole('button', { name: 'Back to files' }).click();
    await Page.waitForTimeout(400);
    await Page.locator('.file-card').filter({ hasText: 'Default Project' }).locator('.card-title button').click();
    await Page.waitForTimeout(1800);
    await Page.locator('#DocumentSequence [data-sheet="0"]').click();
    await Page.waitForTimeout(1400);
    const Overview = await Page.evaluate(() => ({
        Sheet: Math.round(document.querySelector('#PaperPage').getBoundingClientRect().height / (Number(document.querySelector('#PaperPage').style.zoom) || 1)),
        Clip: document.querySelector('#PaperPage').scrollHeight - document.querySelector('#PaperPage').clientHeight,
        Plate: !!document.querySelector('.ov-plate'),
        Sections: [...document.querySelectorAll('.overview-doc .ov-heading')].map(Node => Node.textContent.trim()),
        Contents: document.querySelectorAll('.ov-contents li').length,
        Facts: [...document.querySelectorAll('.ov-facts span')].map(Node => Node.textContent.trim()),
        History: document.querySelectorAll('.ov-history li').length,
        // The cover is a report page, not a dashboard: no facts strip, file table or build panel competing with the render.
        Extras: ['.ov-glance', '.ov-files', '.ov-build', '.ov-cover-facts'].filter(Selector => document.querySelector(Selector)).length }));
    assert.equal(Overview.Sheet, 1123, 'the overview prints on one A4 sheet');
    assert(Overview.Clip <= 0, 'the overview does not overflow its sheet');
    assert(Overview.Plate, 'the overview leads with the project render as a cover plate');
    assert(Overview.Sections[0] === 'In this project', 'the overview opens with the pages the project holds');
    assert(Overview.Sections.every(Title => Title === 'In this project' || Title === 'Versions'), 'the overview keeps to its short lists');
    assert.equal(Overview.Extras, 0, 'the cover carries no second facts strip, file table or build panel');
    assert(Overview.Facts.length >= 3 && Overview.Facts.length <= 4, 'the facts stay on one line');
    assert(Overview.Contents >= 3, 'contents list the project pages');
    // One revision is not a history: a project that never changed shows no Versions list at all.
    assert.equal(Overview.History, 0, 'a single revision does not get a versions list');

    // The rail separates the file's own pages: one screenshot per level, Overview.md, then Project settings as its own item.
    const Rail = await Page.evaluate(() => ({
        Title: document.querySelector('#RailTitle').textContent.trim(),
        Count: document.querySelector('#RailCount').textContent.trim(),
        Levels: [...document.querySelectorAll('#PreviewSequence .preview-thumb')].map(Thumb => ({
            Level: Thumb.classList.contains('is-level'),
            Shot: !!Thumb.querySelector('.level-shot img'),
            Tag: Thumb.querySelector('.level-shot-tag')?.textContent.trim() || '',
            Name: Thumb.querySelector(':scope > span:last-child')?.textContent.replace(/\s+/g, ' ').trim() || '' })),
        Documents: [...document.querySelectorAll('#DocumentSequence .preview-thumb')].map(Thumb => Thumb.textContent.replace(/\s+/g, ' ').trim()),
        Settings: [...document.querySelectorAll('#SettingsSequence .preview-thumb')].map(Thumb => Thumb.textContent.replace(/\s+/g, ' ').trim()),
        SettingsHidden: document.querySelector('#SettingsRail').hidden }));
    assert.equal(Rail.Title, Rail.Levels.length === 1 ? 'Level' : 'Levels', 'the rail header names the levels it lists, in the right number');
    assert.equal(Rail.Count, String(Rail.Levels.length), 'the rail header counts the levels');
    assert(Rail.Levels.length >= 1 && Rail.Levels.every(Level => Level.Level && Level.Shot), 'every level is a screenshot of the level, not a page mockup');
    assert.match(Rail.Levels[0].Tag, /^(CAM \d{2}|UV layout|Metadata)$/, 'a level tile names the camera it was rendered from');
    assert.match(Rail.Levels[0].Name, /^1 ?.+/, 'a level tile numbers and names the level');
    assert.equal(Rail.Documents.length, 1, 'Overview.md is the only document item');
    assert.match(Rail.Documents[0], new RegExp(`^${Rail.Levels.length + 1} ?Overview\\.md$`), 'Overview.md follows the levels in the rail');
    assert.equal(Rail.Settings.length, 1, 'Project settings is a separate rail item, not part of Overview.md');
    assert.match(Rail.Settings[0], new RegExp(`^${Rail.Levels.length + 2} ?Project settings`), 'the settings item is the settings page, numbered after Overview.md');

    // Picking a level in the rail shows that level: the page names it, the eyebrow names one level, and the tile is marked current.
    await Page.locator('#PreviewSequence .preview-thumb').first().click();
    await Page.waitForTimeout(700);
    const ChosenLevel = await Page.evaluate(() => ({
        Title: document.querySelector('#PreviewTitle').textContent.trim(),
        Eyebrow: document.querySelector('#PreviewEyebrow').textContent.trim(),
        Current: [...document.querySelectorAll('#PreviewSequence .preview-thumb')].findIndex(Thumb => Thumb.getAttribute('aria-current') === 'true'),
        Position: document.querySelector('#PreviewIndex').textContent.trim() }));
    assert.equal(ChosenLevel.Title, Rail.Levels[0].Name.replace(/^\d+ ?/, ''), 'the rail selects the level it names');
    assert.match(ChosenLevel.Eyebrow, /^LEVEL 01 · VERSION \d+$/, 'the eyebrow names one level, not the whole group');
    assert.equal(ChosenLevel.Current, 0, 'the rail marks the selected level');
    assert.match(ChosenLevel.Position, /^1 \/ \d+$/, 'the footer reports the level position');
    assert.equal(Rail.SettingsHidden, false, 'the settings group is shown for a project');

    // Filtering the rail hides the other pages and says so when nothing matches.
    await Page.fill('#RailFilter', 'settings');
    await Page.waitForTimeout(400);
    const Filtered = await Page.evaluate(() => ({
        Levels: document.querySelectorAll('#PreviewSequence .preview-thumb').length,
        Documents: document.querySelector('#DocumentRail').hidden,
        Settings: document.querySelectorAll('#SettingsSequence .preview-thumb').length,
        Title: document.querySelector('#RailTitle').textContent.trim(),
        Count: document.querySelector('#RailCount').textContent.trim() }));
    assert.equal(Filtered.Levels, 0, 'the filter drops levels that do not match');
    assert.equal(Filtered.Documents, true, 'the filter drops the Overview.md group when it does not match');
    assert.equal(Filtered.Settings, 1, 'Project settings can be filtered to on its own');
    assert.deepEqual([Filtered.Title, Filtered.Count], ['Page', '1'], 'the header reports what the filter found, not the levels it hid');
    await Page.fill('#RailFilter', 'nothing here');
    await Page.waitForTimeout(300);
    assert.equal(await Page.locator('#RailEmpty').isVisible(), true, 'an empty filter result says so');
    await Page.fill('#RailFilter', '');
    await Page.waitForTimeout(300);

    // Project settings at full width: two columns, nothing outside the sheet, and the form paginates over A4 sheets.
    await Page.locator('#SettingsSequence [data-sheet="1"]').click();
    await Page.waitForTimeout(1200);
    await Page.getByRole('button', { name: /Project settings/ }).first().click();
    await Page.waitForTimeout(1500);
    const Wide = await FormState();
    assert.equal(Wide.Tight, false, 'a full-size sheet keeps two-column rows');
    assert.deepEqual(Wide.Spilling, [], 'no field spills past the sheet at 1440');
    assert(Wide.LabelSpan <= 24, `labels share the same column at full width (${Wide.Labels.join(', ')})`);
    assert.match(SketchBinding, /\.sketch files open in SolidArc/);
    // The Render section names the engine and sets a frame cap, as the editor's render settings do.
    const Render = await Page.evaluate(() => ({
        Engines: [...document.querySelectorAll('.engine-picker button')].map(Button => Button.textContent.trim()),
        Chosen: document.querySelector('.engine-picker button[aria-checked="true"]')?.textContent.trim(),
        Caps: [...document.querySelectorAll('[data-path="Render.FrameRate"] option')].map(Option => Option.value),
        Cap: document.querySelector('[data-path="Render.FrameRate"]').value,
        Vsync: !!document.querySelector('[data-path="Render.VSync"]:checked') }));
    assert.deepEqual(Render.Engines, ['Open PBR Direct', 'DDGI Raytracing', 'Surfel GI · High End', 'Path tracer'], 'the render engine picker lists the engine modes');
    assert.equal(Render.Chosen, 'Surfel GI · High End', 'the project default engine is inked');
    assert(Render.Caps.includes('Unlimited') && Render.Caps.includes('60') && Render.Caps.includes('144'), 'the frame rate offers a cap plus unlimited');
    assert.equal(Render.Cap, '60', 'the sample project is capped at 60 fps');
    assert(Render.Vsync, 'V-Sync is on by default');
    // Sizes are reported in A4 (layout) pixels, so the fitted zoom of the desk does not change them.
    const Deck = await Page.evaluate(() => { const Zoom = Number(document.querySelector('#PaperPage').style.zoom) || 1; return [...document.querySelectorAll('.paper-sheet')].map(Sheet => ({
        Height: Math.round(Sheet.getBoundingClientRect().height / Zoom),
        Clipped: Sheet.scrollHeight - Sheet.clientHeight,
        Used: Math.round([...Sheet.querySelectorAll('.paper-block')].reduce((Sum, Block) => { const Style = getComputedStyle(Block); return Sum + Block.getBoundingClientRect().height / Zoom + parseFloat(Style.marginTop || 0) + parseFloat(Style.marginBottom || 0); }, 0)),
        Footer: Sheet.querySelector('.page-foot-number').textContent,
        Headings: [...Sheet.querySelectorAll('.form-heading')].map(Node => Node.textContent.replace(/\s+/g, ' ').trim()),
        Last: Sheet.querySelector('.paper-block:last-child')?.dataset.section || Sheet.querySelector('.paper-block:last-child')?.className
    })); });
    assert(Deck.length >= 2, `the form continues over more than one A4 sheet (${Deck.length})`);
    assert(Deck.every(Sheet => Sheet.Height === 1123), 'every sheet is a full A4 page');
    assert(Deck.every(Sheet => Sheet.Used <= 1016), 'no sheet is overfull: its sections fit inside the page');
    assert(Deck.every(Sheet => Sheet.Clipped <= 0), 'no sheet clips its content');
    assert.deepEqual(Deck.map(Sheet => Sheet.Footer), Deck.map((Sheet, Index) => `Project settings, sheet ${Index + 1} of ${Deck.length} · Page ${3 + Index} of ${Deck.length + 2}`), 'each sheet prints its own sheet and page count');
    assert.equal(await Page.locator('.preview-thumb .sheet-count').count(), 1, 'the rail says how many sheets the form prints over');
    // Changing the engine keeps the value and re-paginates without losing the sheet.
    await Page.locator('.engine-picker button', { hasText: 'Path tracer' }).click();
    await Page.waitForTimeout(900);
    assert.equal(await Page.evaluate(() => document.querySelector('.engine-picker button[aria-checked="true"]').textContent.trim()), 'Path tracer', 'the engine choice sticks');
    await Page.locator('.engine-picker button', { hasText: 'Surfel GI' }).click();
    await Page.waitForTimeout(700);
    assert.equal(new Set(Deck.map(Sheet => Math.round(Sheet.Used))).size, Deck.length, 'the sections are distributed over the sheets, not repeated');

    // Page arrows turn A4 sheets inside the form before leaving it.
    const Pages = [];
    for (let Step = 0; Step < Deck.length; Step++)
    {
        Pages.push(await Page.evaluate(() => ({ Index: document.querySelector('#PreviewIndex').textContent, Current: [...document.querySelectorAll('.paper-sheet')].findIndex(Sheet => Sheet.classList.contains('is-current')) })));
        if (Step < Deck.length - 1) { await Page.getByRole('button', { name: 'Next' }).click(); await Page.waitForTimeout(500); }
    }
    assert(Pages.slice(1).every((Page, Index) => Page.Current === Index + 1), 'Next moves through the form one A4 sheet at a time');
    assert(Pages.every(Page => /\d+ ?[–-]? ?\d+ \/ \d+|\d+ \/ \d+/.test(Page.Index)), 'the reader reports the page position');

    // Narrower windows scale the sheet down; each sheet still keeps every field inside it and the deck re-paginates.
    for (const Width of [1200, 1000, 760])
    {
        await Page.setViewportSize({ width: Width, height: 900 });
        await Page.waitForTimeout(900);
        const Narrow = await FormState();
        const Sheets = await Page.evaluate(() => { const Zoom = Number(document.querySelector('#PaperPage').style.zoom) || 1; return [...document.querySelectorAll('.paper-sheet')].map(Sheet => ({ Used: Math.round([...Sheet.querySelectorAll('.paper-block')].reduce((Sum, Block) => Sum + Block.getBoundingClientRect().height / Zoom, 0)), Height: Math.round(Sheet.getBoundingClientRect().height / Zoom), Clipped: Sheet.scrollHeight - Sheet.clientHeight })); });
        assert.deepEqual(Narrow.Spilling, [], `no field spills past the sheet at ${Width}`);
        assert(Sheets.length >= 1, `the form still paginates at ${Width}`);
        assert(Sheets.every(Sheet => Sheet.Used <= 1016 && Sheet.Height === 1123 && Sheet.Clipped <= 0), `every sheet stays a full A4 page with its sections inside it at ${Width}`);
        const Bottom = await Page.evaluate(() => { const Zoom = Number(document.querySelector('#PaperPage').style.zoom) || 1; return [...document.querySelectorAll('.paper-sheet')].map(Sheet => { const Blocks = [...Sheet.querySelectorAll('.paper-block')]; return Blocks.length ? Math.round((Math.max(...Blocks.map(Block => Block.getBoundingClientRect().bottom)) - Sheet.querySelector('.page-foot').getBoundingClientRect().top) / Zoom) : -1; }); });
        assert(Bottom.every(Gap => Gap <= 1), `no section runs under the sheet footer at ${Width}`);
        if (Width === 1000) assert.equal(Narrow.Tight, true, 'a scaled-down sheet switches to one column');
        assert(Narrow.LabelSpan <= 24, `labels share one column at ${Width} (${Narrow.Labels.join(', ')})`);
    }
    await Page.setViewportSize({ width: 1440, height: 1000 });
    await Page.waitForTimeout(900);
    // Every view the toolbar offers is a drawn icon, and the page arrows are the only ones that step pages.
    const Icons = await Page.evaluate(() => ({
        Arrows: [...document.querySelectorAll('#Previous svg use, #Next svg use')].map(Node => Node.getAttribute('href')),
        Chevrons: [...document.querySelectorAll('.collapse-toggle svg use')].map(Node => Node.getAttribute('href')),
        Browse: !!document.querySelector('#BrowseRail svg use[href="#arrow-up-right"]'),
        Text: [...document.querySelectorAll('#Previous, #Next, .collapse-toggle')].map(Node => Node.textContent.trim()) }));
    assert.deepEqual(Icons.Arrows, ['#chevron-left', '#chevron-right'], 'the page arrows are chevrons');
    assert(Icons.Chevrons.every(Name => /^#chevron-(left|right)$/.test(Name)), 'the pane toggles are chevrons, not text glyphs');
    assert(Icons.Browse, 'the browse link uses the drawn up-right arrow');
    assert(Icons.Text.every(Text => Text === ''), 'no arrow button falls back to a text glyph');

    // A project that has changed keeps the versions list; the cover still fills its sheet, and the plate never runs under the footer.
    await Page.getByRole('button', { name: 'Back to files' }).click();
    await Page.waitForTimeout(500);
    await Page.locator('.file-card').filter({ hasText: 'Harbour lights' }).locator('.card-title button').click();
    await Page.waitForTimeout(2200);
    await Page.locator('#DocumentSequence [data-sheet="0"]').click();
    await Page.waitForTimeout(1600);
    const Changed = await Page.evaluate(() => {
        const Paper = document.querySelector('#PaperPage');
        const Zoom = Number(Paper.style.zoom) || 1;
        const Box = Paper.getBoundingClientRect();
        const Sections = [...document.querySelectorAll('.overview-doc .ov-heading')].map(Node => Node.textContent.trim());
        const Versions = [...document.querySelectorAll('.ov-history li')].map(Node => Node.querySelector('b').textContent.trim());
        const Rows = [...document.querySelectorAll('.overview-doc button')];
        return {
            Sections,
            Versions,
            Clip: Paper.scrollHeight - Paper.clientHeight,
            UnderFooter: Rows.some(Row => Row.getBoundingClientRect().bottom > Box.bottom - 40),
            Captions: [...document.querySelectorAll('.ov-contents .ov-entry small')].map(Node => Node.textContent.trim()) };
    });
    assert.deepEqual(Changed.Sections, ['In this project', 'Versions'], 'a project with history lists its versions under the pages');
    assert.deepEqual(Changed.Versions, ['Version 3', 'Version 2', 'Version 1'], 'every revision is listed, newest first');
    assert.equal(Changed.Clip <= 0, true, 'the cover fills the sheet without overflowing it');
    assert.equal(Changed.UnderFooter, false, 'no cover row runs under the sheet footer');
    assert(Changed.Captions.slice(0, 3).every(Caption => /^Level \d{2}$/.test(Caption)), 'each contents caption names one page, not the group');

    assert.deepEqual(Errors, [], 'the prototype reports no script errors');
    console.log('PASS: format-bound editors, format-driven thumbnails, drawn arrow icons, a rail of level screenshots with Project settings split out, and the settings form paginated over A4 sheets.');
}
catch (Failure)
{
    console.error(Failure);
    console.error('Page errors:', Errors);
    process.exitCode = 1;
}
finally
{
    await Browser.close();
    Stop();
}
