import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

// The rev rail is mounted as a Project Zero Editor workspace: an outliner on the left runs the node list, the centre
// viewport draws the rail through the engine's ink passes (2D flat, or 3D on a curved panel), and the inspector on the
// right edits whichever node is selected. This checks the three docks exist, that the chrome matches the editor's own
// class names, that the .slang programs really are in the page and are the engine's (hash for hash), that the viewport
// switches between 2D and 3D and the 3D pass actually renders, and that hiding a node in the outliner takes its ink out
// of the viewport.
const Folder = path.dirname(fileURLToPath(import.meta.url));
const Root = path.resolve(Folder, '../..');
const Port = Number(process.env.CLUSTER_EDITOR_PORT || 8787);
const Url = `http://127.0.0.1:${Port}/ClusterEditor.html`;
const Page_ = path.join(Root, 'Experimental/CarHMI/ClusterEditor.html');
const Slang = {
  'Engine/Shaders/Sketcher/SketcherCadStroke.slang': path.join(Root, '.cache/frontier-source/Engine/Shaders/Sketcher/SketcherCadStroke.slang'),
  'Engine/Shaders/Colour/ColourRampSampling.slang': path.join(Root, '.cache/frontier-source/Engine/Shaders/Colour/ColourRampSampling.slang'),
  'Engine/Shaders/Sketcher/SketcherSurface.slang': path.join(Root, '.cache/frontier-source/Engine/Shaders/Sketcher/SketcherSurface.slang'),
};
const { readFileSync } = await import('node:fs');
const { createHash } = await import('node:crypto');
const Server = spawn('python3', ['-m', 'http.server', String(Port), '--bind', '127.0.0.1', '--directory', path.join(Root, 'Experimental/CarHMI')], { stdio: 'ignore' });
const Stop = () => { try { Server.kill('SIGTERM'); } catch {} };
process.on('exit', Stop);
await new Promise(Resolve => setTimeout(Resolve, 700));

// 1. The page carries the engine's programs verbatim — same bytes, same hash, same line count as the engine source.
const Page = readFileSync(Page_, 'utf8');
for (const [Source, File] of Object.entries(Slang))
{
    const Engine = readFileSync(File, 'utf8');
    const Digest = createHash('sha1').update(Engine).digest('hex').slice(0, 10);
    assert(Page.includes(`data-path="${Source}"`), `the page embeds ${Source}`);
    assert(Page.includes(`data-sha="${Digest}"`), `${Source} carries the engine source's hash (${Digest})`);
    assert(Page.includes(Engine.trimEnd()), `${Source} is embedded byte for byte`);
}
assert(Page.includes('NO ENGINE CONNECTION'), 'the viewport says it is a browser preview');
assert(!/http:\/\/|https:\/\//.test(Page.replace(/xmlns="[^"]*"/g, '')), 'the page has no external references');

const Browser = await chromium.launch({ executablePath: process.env.FRONTIER_BROWSER_EXECUTABLE || '/tmp/chromium', args: ['--no-sandbox'] });
const Viewport = await Browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const Errors = [];
Viewport.on('pageerror', Error => Errors.push(Error.message));
Viewport.on('console', Message => { if (Message.type() === 'error') Errors.push(Message.text()); });
const Read = () => Viewport.evaluate(() => window.ClusterEditor.Read());

try
{
    await Viewport.goto(Url, { waitUntil: 'load' });
    await Viewport.waitForFunction(() => document.fonts.status === 'loaded');
    await Viewport.waitForTimeout(400);

    // 2. The three docks, in the editor's own class names, left-to-right.
    assert.equal(await Viewport.locator('.workspace .dock.left .outliner-rows').count(), 1, 'the outliner is the left dock');
    assert.equal(await Viewport.locator('.workspace .dock.centre .scene-image').count(), 1, 'the cluster is the centre viewport');
    assert.equal(await Viewport.locator('.workspace .dock.right .inspector-scroll').count(), 1, 'the inspector is the right dock');
    assert.equal(await Viewport.locator('.outliner-heading h1').textContent(), 'Outliner', 'the outliner heading reads Outliner');
    assert.equal(await Viewport.locator('.stats button').count(), 2, 'the stats row has a visible and a hidden tile');
    assert.equal(await Viewport.locator('.outliner-footer span').count(), 4, 'the outliner footer carries the engine readouts');
    const Boxes = await Viewport.evaluate(() => ['.dock.left', '.dock.centre', '.dock.right'].map((Selector) => document.querySelector(Selector).getBoundingClientRect().x));
    assert(Boxes[0] < Boxes[1] && Boxes[1] < Boxes[2], 'the docks run outliner, viewport, inspector');

    // 3. The outliner lists the rail's parts, with the depth column and the amber selection the editor uses.
    const Rows = await Viewport.locator('.outliner-row').count();
    assert.equal(Rows, 20, `the outliner lists the rail's 20 nodes (${Rows})`);
    assert.equal(await Viewport.locator('.outliner-row.selected').getAttribute('data-row'), 'hero', 'the cluster root starts selected');
    assert(await Viewport.locator('.outliner-row[data-row="bay56"]').evaluate((Node) => getComputedStyle(Node).getPropertyValue('--depth').trim()) === '2', 'a bay sits two levels in');
    assert.equal(await Viewport.locator('.outliner-row .row-status').count(), 20, 'every row carries a status badge');

    // 4. The inspector opens on the selected node and follows the outliner.
    assert.equal(await Viewport.locator('.inspector-heading h1').textContent(), 'Rev Rail', 'the inspector opens on the cluster');
    await Viewport.click('.outliner-row[data-row="speed"]');
    assert.equal(await Viewport.locator('.inspector-heading h1').textContent(), 'Road Speed', 'selecting a row opens its inspector');
    assert((await Viewport.locator('.inspector-heading .breadcrumbs').textContent()).includes('Cluster'), 'the breadcrumbs name the cluster');
    const Boxes2 = await Viewport.locator('#Inspector .readout').allTextContents();
    assert(Boxes2.some((Line) => /61 × 91 ink/.test(Line)), 'the inspector lists the measured ink box');
    await Viewport.click('.outliner-row[data-row="bay56"]');
    assert((await Viewport.locator('#Inspector pre.source code i[data-hit]').count()) > 0, 'the bay shows the shader line that draws it');
    assert((await Viewport.locator('#Inspector pre.source code').textContent()).includes('CadStrokeCoverage'), 'the highlighted line is the coverage function');

    // 5. The viewport draws the cluster through those passes: the ink is really on the canvas.
    const Ink = await Viewport.evaluate(() =>
    {
        const Read = window.ClusterEditor;
        Read.Pause(true);
        Object.assign(Read.Car, { Speed: 110, Gear: 5, Rpm: 5150 });
        Read.Paint();
        return {
            Gear: Read.Sample(510, 170, 190, 210),
            Speed: Read.Sample(870, 210, 280, 100),
            Empty: Read.Sample(1160, 430, 30, 20),
            Plate: Read.Sample(995, 45, 145, 40),
            Bay: Read.Sample(570, 40, 185, 90)
        };
    });
    assert(Ink.Gear > 40, `the gear numeral is drawn (${Ink.Gear})`);
    assert(Ink.Speed > 20, `the road speed is drawn (${Ink.Speed})`);
    assert(Ink.Plate > 20, `the rev count is drawn (${Ink.Plate})`);
    assert(Ink.Bay > 20, `the live bay is lit (${Ink.Bay})`);
    assert(Ink.Empty < 12, `the empty corner stays black (${Ink.Empty}, panel bevel only)`);

    // 6. Hiding a group in the outliner takes its ink out of the viewport, and showing it puts it back.
    const Lit = () => Viewport.evaluate(() => window.ClusterEditor.Sample(870, 210, 280, 100));
    await Viewport.click('.outliner-row[data-row="readings"] .visibility');
    await Viewport.waitForTimeout(120);
    assert((await Lit()) < 30, `hiding the readings clears the road speed (${await Lit()})`);
    assert.equal(await Viewport.locator('.stats strong').first().textContent(), '19', 'the visible count follows');
    await Viewport.click('.outliner-row[data-row="readings"] .visibility');
    await Viewport.waitForTimeout(120);
    assert((await Lit()) > 30, 'showing them draws it again');

    // 7. 2D and 3D: the switch moves the cluster onto a curved panel and the WebGL pass renders it.
    assert.equal((await Read()).View, '2d', 'the viewport opens flat');
    await Viewport.click('#View3D');
    await Viewport.waitForTimeout(500);
    assert.equal((await Read()).View, '3d', 'the toolbar switches to 3D');
    assert.equal(await Viewport.locator('#stage3d').isVisible(), true, 'the 3D canvas is shown');
    assert.equal(await Viewport.locator('#stage2d').isVisible(), false, 'the flat canvas is put away');
    const Gl = await Viewport.evaluate(() =>
    {
        const Canvas = document.querySelector('#Stage3D');
        const Context = Canvas.getContext('webgl2');
        const Pixels = new Uint8Array(4 * 16);
        Context.readPixels(Math.floor(Canvas.width / 2), Math.floor(Canvas.height / 2), 4, 4, Context.RGBA, Context.UNSIGNED_BYTE, Pixels);
        return { Error: Context.getError(), Centre: [...Pixels.slice(0, 12)], Width: Canvas.width };
    });
    assert.equal(Gl.Error, 0, 'the 3D pass reports no GL error');
    assert(Gl.Width > 300, 'the 3D canvas is sized to the viewport');
    assert(Gl.Centre.some((Value) => Value > 12), `the panel is lit at the centre (${Gl.Centre})`);
    assert((await Viewport.locator('#ViewTag').textContent()).includes('3D'), 'the viewport tag names the 3D view');
    assert((await Viewport.locator('#ViewportFooter').textContent()).includes('CURVED'), 'the footer names the curved panel');
    await Viewport.click('#View2D');
    await Viewport.waitForTimeout(200);
    assert.equal(await Viewport.locator('#stage2d').isVisible(), true, 'the flat viewport comes back');

    // 8. The passes change what the viewport draws; the skin and the drive mode retune it.
    assert.equal((await Read()).Pipeline, 'band', 'the viewport opens on the band pass');
    await Viewport.selectOption('#Pipeline', 'ramp');
    assert.equal((await Read()).Pipeline, 'ramp', 'the pass menu switches the ink');
    assert((await Viewport.locator('#ViewTag').textContent()).includes('RAMP'), 'the viewport tag follows the pass');
    await Viewport.selectOption('#Pipeline', 'band');
    await Viewport.selectOption('#Skin', 'photon');
    assert.equal((await Read()).Skin, 'photon', 'the skin menu retunes the cluster');
    assert.equal(await Viewport.evaluate(() => getComputedStyle(document.querySelector('#Ink')).getPropertyValue('opacity')), '1', 'the flat canvas stays visible');
    await Viewport.selectOption('#Mode', '2');
    assert.equal((await Read()).Mode, 'eco', 'the mode menu changes the drive mode');
    await Viewport.click('.outliner-row[data-row="hero"]');
    assert((await Viewport.locator('#Inspector').textContent()).includes('Eco'), 'the inspector follows the mode');

    // 9. The model still drives the instruments, and the inspector's live readouts agree with it.
    const Values = await Viewport.evaluate(() =>
    {
        window.ClusterEditor.Pause(false);
        window.ClusterEditor.Step(4);
        return window.ClusterEditor.Read();
    });
    assert(Values.Speed > 60 && Values.Speed < 268, `the model moves (${Values.Speed.toFixed(0)} mph, up to 268)`);
    assert.equal(Values.RpmText, String(Math.round(Values.Rpm)), 'the rev plate matches the model');
    assert.equal(Values.SpeedText, String(Math.round(Values.Speed)), 'the road speed matches the model');
    await Viewport.evaluate(() => window.ClusterEditor.Select('hero'));
    await Viewport.waitForTimeout(120);
    const Live = await Viewport.locator('#Inspector [data-live="speed"]').textContent();
    assert(Live.includes('mph'), `the inspector reads the live speed (${Live})`);

    // 10. Search and the col-resize handles behave like the editor's.
    await Viewport.fill('#Search', 'bay');
    await Viewport.waitForTimeout(80);
    assert.equal(await Viewport.locator('.outliner-row').count(), 5, 'search narrows the outliner to the four bays and their rail');
    await Viewport.fill('#Search', '');
    await Viewport.waitForTimeout(80);
    const Before = await Viewport.evaluate(() => document.querySelector('.dock.left').getBoundingClientRect().width);
    const Handle = await Viewport.locator('#DividerLeft').boundingBox();
    await Viewport.mouse.move(Handle.x + 3, Handle.y + 200);
    await Viewport.mouse.down();
    await Viewport.mouse.move(Handle.x + 63, Handle.y + 200, { steps: 4 });
    await Viewport.mouse.up();
    const After = await Viewport.evaluate(() => document.querySelector('.dock.left').getBoundingClientRect().width);
    assert(After > Before + 30, `the outliner dock resizes (${Before} → ${After})`);

    // 11. Nothing threw along the way.
    assert.deepEqual(Errors, [], `no page errors (${Errors.join(' · ')})`);
    console.log('ClusterEditor: PASS');
}
finally
{
    await Browser.close();
    Stop();
}
