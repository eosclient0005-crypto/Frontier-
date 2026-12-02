/*==========================================================================================================================================
                                                               BROWSER.JS
==========================================================================================================================================*/
// 🧩 Reference-rendered previews, selectable sample revisions and local file access; native hand-off remains explicit.
'use strict';

//------------------------------------------------------------------------------------------------------------------------
//                                                     FILE CATALOGUE AND PREFERENCES
//------------------------------------------------------------------------------------------------------------------------

const Query = Selector => document.querySelector(Selector);
const Escape = Text => String(Text).replace(/[&<>"']/g, Character => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[Character]));
const Icon = Name => `<svg class="icon" aria-hidden="true"><use href="#${Name}"/></svg>`;
function RetrievePreference(Key, Fallback)
{
    try { return JSON.parse(localStorage.getItem(Key)) ?? Fallback; } catch { return Fallback; }
}
function PersistPreference(Key, Content)
{
    try { localStorage.setItem(Key, JSON.stringify(Content)); } catch { Notify('Browser storage is unavailable. Changes last for this session only.'); }
}
// 🧩 A sample workspace: the project Frontier opens with, plus documents that show how each format is thumbnailed and opened. Every
// entry is a fixture — the previews are reference renders, not decoded files, and nothing here is written to disk.
// 📝 Settings carried by an entry (Settings) are laid over the project defaults, so the sample pages differ where their files would.
const DefaultProjectToken = 'default';
const Catalogue = [
    {Token:DefaultProjectToken,Title:'Default Project',Extension:'.projectspace',Category:'project',
     Description:'The project Frontier opens with. Reference studio preview until native project decoding is connected.',
     Context:'1 level · studio sample',Opened:'Always available',Path:'Projects/Default Project/Default.projectspace',
     Views:['Default scene'],Notes:[],Revisions:['Current'],
     Settings:{Project:{Description:'A reference studio scene: a machined actuator on a sand floor, lit by one warm key light. It is the project every new Frontier workspace starts from.'}}},
    {Token:'harbour-lights',Title:'Harbour lights',Extension:'.projectspace',Category:'project',
     Description:'A night harbour level used to test the path tracer and the sky reflections.',
     Context:'3 levels · night lighting',Opened:'Yesterday',Path:'Projects/Harbour lights/Harbour lights.projectspace',
     Views:['Quay wall','Crane deck','Water pass'],Angle:-.62,Notes:[],Revisions:['Water reflections rebaked','Crane rig added','Current'],
     Settings:{Project:{Version:'0.4.2',Description:'A night harbour built to test the path tracer: wet quay stones, crane floodlights and a slow tide. The skies are the same analytic studio environment the browser preview uses.'},
               Render:{Width:2560,Height:1440,Engine:'pathtrace',ShadowAlgorithm:'bvh4',FrameRate:'60'}}},
    {Token:'actuator-housing',Title:'Actuator housing',Extension:'.assembly',Category:'cad',
     Description:'Machined housing with radial cooling fins, tie rods and a bolted end flange.',
     Context:'Assembly · 42 bodies',Opened:'2 days ago',Path:'Parts/Actuator/Actuator housing.assembly',
     Views:['Exploded','Section'],Angle:.62,Notes:[],Revisions:['Rib radius tightened','Current'],
     Settings:{Project:{Version:'1.2.0'},Render:{Width:1920,Height:1200,Engine:'openpbr'}}},
    {Token:'shaft-bracket',Title:'Shaft bracket',Extension:'.assembly',Category:'cad',
     Description:'Sheet bracket and bearing block for the actuator shaft; two bolt patterns, one datum.',
     Context:'Assembly · 11 bodies',Opened:'3 days ago',Path:'Parts/Bracket/Shaft bracket.assembly',
     Views:['Isometric','Front'],Angle:1.28,Notes:[],Revisions:['Current']},
    {Token:'housing-study',Title:'Housing study',Extension:'.sketch',Category:'cad',
     Description:'Drafting sketch of the housing outline: construction circles, centre lines and one dimension chain.',
     Context:'Sketch · 24 entities',Opened:'Last week',Path:'Sketches/Actuator/Housing study.sketch',
     Views:['Plan','Elevation'],Angle:-.35,Notes:[],Revisions:['Current']},
    {Token:'pump-volute',Title:'Pump volute',Extension:'.geometry',Category:'geometry',
     Description:'Imported volute shell, kept for the UV and normal checks.',
     Context:'Geometry · 18.4k tris',Opened:'Last week',Path:'Imports/Pump/Pump volute.geometry',
     Views:['Shaded','UV layout','Metadata'],Angle:2.05,Notes:[],Revisions:['Re-imported from STEP','Current']}
];
let NewProjectSequence = 0;
function CreateProject()
{
    NewProjectSequence += 1;
    const Title = NewProjectSequence === 1 ? 'New Project' : `New Project ${NewProjectSequence}`;
    const Entry = {Token:`new-${Date.now()}-${NewProjectSequence}`,Title,Extension:'.projectspace',Category:'project',Blank:true,Imported:true,Description:'A blank scene. It opens in Frontier only; no other workspace is launched.',Context:'Blank scene · this session',Opened:'Just now',Path:`Projects/${Title}/${Title.replace(/ /g,'')}.projectspace`,Views:['Blank scene'],Notes:[],Revisions:[]};
    Catalogue.push(Entry);
    ActiveFilter = 'all'; Query('#Search').value = '';
    document.querySelectorAll('[data-filter]').forEach(Button => Button.classList.toggle('active',Button.dataset.filter === 'all'));
    ConstructCatalogue();
    Notify(`${Title} created as a blank scene for this session. Saving .projectspace files needs the native editor.`);
    return Entry;
}
// 🧩 Two native editors, each owning its own formats: Frontier (scenes, levels, play) opens .projectspace and documents, SolidArc
// (CAD modelling) opens .assembly and .sketch. There is no per-format choice to make — the extension decides — so the UI reports the
// binding instead of offering a switch that could send a CAD file to the game editor.
const Applications = {
    frontier:{Title:'Frontier',Letter:'A',Mark:'frontier-mark',Caption:'Game editor',Opens:'Scenes, levels, lighting and play',Workspace:'Project workspace'},
    solidarc:{Title:'SolidArc',Letter:'B',Mark:'solidarc-mark',Caption:'CAD modelling',Opens:'Parts, sketches and assemblies',Workspace:'Modelling workspace'}
};
const FormatTitles = {project:'Projects',cad:'CAD',geometry:'Geometry',document:'Documents'};
// One owner per format (and per extension, so a local file is judged by its own suffix).
const FormatApplications = {project:'frontier',cad:'solidarc',geometry:'solidarc',document:'frontier'};
const ExtensionApplications = {
    '.projectspace':'frontier','.project':'frontier','.scene':'frontier',
    '.assembly':'solidarc','.sketch':'solidarc',
    '.geometry':'solidarc','.geometryspace':'solidarc','.step':'solidarc','.stp':'solidarc','.iges':'solidarc','.igs':'solidarc',
    '.md':'frontier'
};
function QueryApplication(Entry){return ExtensionApplications[Entry.Extension] || FormatApplications[Entry.Category] || 'frontier';}
function QueryOtherApplication(Token){return Token === 'solidarc' ? 'frontier' : 'solidarc';}
// The owner is fixed by the format; this only explains it, so nothing can send a sketch to the game editor.
function ExplainBinding(Category)
{
    const Owner = Applications[FormatApplications[Category] || 'frontier'], Other = Applications[QueryOtherApplication(FormatApplications[Category] || 'frontier')];
    Notify(`${FormatTitles[Category] || 'These files'} open in ${Owner.Title}, not ${Other.Title}: the file format decides the editor.`);
}
// Plain-text helpers for the fixed-binding copy.
function Esc(Text){return Escape(Text);}
function QueryFormatList(Token)
{
    const Names = Object.keys(FormatApplications).filter(Category => FormatApplications[Category] === Token).map(Category => FormatTitles[Category].toLowerCase());
    return Names.join(' and ') || 'its own formats';
}
function ConstructOpenWithCard(Entry)
{
    const Token = QueryApplication(Entry), Application = Applications[Token];
    return `<section class="pz-card open-with-card" data-card="Open with"><h3>${Icon('arrow')}Open with<span class="pz-card-note">${Escape(Entry.Extension)}</span></h3>
        <div class="ow-hero" data-application-shown="${Token}">${Icon(Application.Mark)}<b>${Application.Title}</b><small>${Application.Caption} · ${Application.Opens}</small></div>
        <p class="ow-binding" data-owner="${Token}">${Escape(Entry.Extension)} files open in <b>${Application.Title}</b>. ${Applications[QueryOtherApplication(Token)].Title} opens ${Escape(QueryFormatList(QueryOtherApplication(Token)))}.</p>
        <button type="button" class="primary ow-launch" data-launch-selected>Open in ${Application.Title} ${Icon('arrow')}</button></section>`;
}
function ConstructOpenControls()
{
    // The reader states which editor owns this file. There is no switch: the extension decides, so the button can only open that editor.
    const Token = QueryApplication(Selected), Application = Applications[Token];
    Query('#OpenEditorLabel').textContent = Application.Title;
    Query('#OpenEditor').title = `${Application.Title} opens ${Selected.Extension} files`;
    Query('#OpenEditor').dataset.application = Token;
    Query('#OpenEditor').querySelector('use').setAttribute('href', `#${Application.Mark}`);
}
function ConstructLibraryOpenWith()
{
    Query('#LibraryOpenWith').innerHTML = `<div class="pz-heading"><span class="pz-breadcrumbs">Inspector / Library</span><h2>Open with</h2><p>Each format belongs to one editor: projects open in Frontier, parts and sketches in SolidArc.</p></div>
        <section class="pz-card" data-card="Editors"><h3>${Icon('cube')}Editors</h3><div class="ow-app-list">${Object.values(Applications).map(Application =>
            `<div class="ow-app" data-application="${Application.Letter === 'A' ? 'frontier' : 'solidarc'}"><span class="ow-app-seat">${Icon(Application.Mark)}</span><div><strong>${Application.Title}</strong><small>${Application.Caption} · ${Application.Opens}</small></div></div>`).join('')}</div></section>
        <section class="pz-card" data-card="Formats"><h3>${Icon('grid')}Formats</h3>${['project','cad'].map(Category =>
            `<div class="ow-format"><span class="ow-format-name"><span class="format-dot ${Category}"></span>${FormatTitles[Category]}</span><span class="ow-owner" data-owner="${FormatApplications[Category]}">${Icon(Applications[FormatApplications[Category]].Mark)}${Applications[FormatApplications[Category]].Title}</span></div>`).join('')}<p class="ow-note">Fixed by the file format. A .projectspace is a Frontier scene project; an .assembly or .sketch is a SolidArc document.</p></section>`;
}
function LaunchApplication(Entry, Token)
{
    const Application = Applications[Token] || Applications.frontier;
    Query('#LaunchDescription').textContent = Token === 'solidarc'
        ? `${Entry.Extension} files open in SolidArc as CAD documents: sketches, parts and assemblies load for modelling.`
        : `${Entry.Extension} files open in Frontier; scenes, levels and lighting load in the project workspace.`;
    Query('#LaunchTarget').textContent = Token === 'frontier' && Entry.Category === 'document' ? 'Frontier · Document preview' : Application.Title;
    Query('#LaunchMark').innerHTML = `${Icon(Application.Mark)}<span>${Application.Title}</span>`;
    Query('#LaunchMark').dataset.application = Token;
    Query('#LaunchFile').textContent = Entry.Path;
    Query('#LaunchDialog').showModal();
}
let Selected = null;
let ActiveFilter = 'all';
let PreviewIndex = 0;
let ActiveRevision = 0;
let LiveRenderer = null;
let ThumbnailRenderer = null;
let SnapshotPending = false;
let SnapshotFailure = null;
const SnapshotCache = new Map();
const SnapshotJobs = new Map();
let DocumentEnabled = false;
let DocumentSheet = 0; // 0 Overview.md, 1 the Project settings page (the A4 form)
let FormPage = 0;     // the A4 sheet of the Project settings form currently shown
let FormSheets = 0;   // how many A4 sheets the Project settings form needs (0 until measured)
const FormPageRoot = () => Query('#PaperPage');
let Zoom = 100;
let ActiveTab = 'details';
let ToastTimeout;
const Stars = new Set(RetrievePreference('frontier.prototype.browser.stars', [DefaultProjectToken]));
const LocalNotes = RetrievePreference('frontier.prototype.browser.notes', {});
const ObjectURLs = [];
const Theme = RetrievePreference('frontier.appearance.theme', 'oled');
function ConfigureTheme(Name)
{
    const Accepted = ['oled','light','dark'].includes(Name) ? Name : 'oled';
    document.documentElement.dataset.theme = Accepted;
    Query('#Theme').value = Accepted;
    PersistPreference('frontier.appearance.theme', Accepted);
}
function Notify(Message)
{
    Query('#Toast').textContent = Message;
    Query('#Toast').hidden = false;
    clearTimeout(ToastTimeout);
    ToastTimeout = setTimeout(() => Query('#Toast').hidden = true, 5000);
}
function ToggleStar(Token)
{
    Stars.has(Token) ? Stars.delete(Token) : Stars.add(Token);
    PersistPreference('frontier.prototype.browser.stars', [...Stars]);
    ConstructCatalogue();
    if (Selected) ConfigureStarButton();
}
function ConfigureStarButton()
{
    Query('#StarReader').setAttribute('aria-pressed', String(Stars.has(Selected.Token)));
    Query('#StarReader').style.color = Stars.has(Selected.Token) ? 'var(--accent)' : '';
    Query('#StarReader').setAttribute('aria-label', Stars.has(Selected.Token) ? 'Unstar file' : 'Star file');
}
function ConstructCatalogue()
{
    const Search = Query('#Search').value.trim().toLocaleLowerCase();
    const Entries = Catalogue.filter(Entry => (!Search || `${Entry.Title} ${Entry.Extension} ${Entry.Category}`.toLocaleLowerCase().includes(Search)) &&
        (ActiveFilter === 'all' || ActiveFilter === 'recent' || (ActiveFilter === 'starred' && Stars.has(Entry.Token)) || ActiveFilter === Entry.Category));
    if (Query('#Sort').value === 'name') Entries.sort((First, Second) => First.Title.localeCompare(Second.Title));
    Query('#AllCount').textContent = Catalogue.length;
    Query('#TallyProjects').textContent = Catalogue.filter(Entry => Entry.Category === 'project').length;
    Query('#TallyStarred').textContent = Catalogue.filter(Entry => Stars.has(Entry.Token)).length;
    Query('#CollectionCount').textContent = `${Entries.length} ${Entries.every(Entry => !Entry.Imported) ? 'project' : 'file'}${Entries.length === 1 ? '' : 's'}`;
    Query('#CollectionTitle').textContent = ({all:'Projects',recent:'Recently opened',starred:'Starred files',project:'Projects',cad:'CAD',geometry:'Geometry'})[ActiveFilter];
    Query('#Empty').hidden = Entries.length !== 0;
    Query('#Cards').innerHTML = Entries.map(Entry => `<article class="file-card"><button class="card-preview" data-open="${Escape(Entry.Token)}" aria-label="Preview ${Escape(Entry.Title)}">${ConstructThumbnail(Entry, 0, 0)}${Entry.Imported ? '<span class="preview-caption-tag">LOCAL FILE</span>' : ''}</button><button class="star-button" data-star="${Escape(Entry.Token)}" aria-label="${Stars.has(Entry.Token) ? 'Unstar' : 'Star'} ${Escape(Entry.Title)}" aria-pressed="${Stars.has(Entry.Token)}">${Icon('star')}</button><div class="card-text"><div class="card-title"><button data-open="${Escape(Entry.Token)}">${Escape(Entry.Title)}</button><span class="extension">${Escape(Entry.Extension)}</span></div><div class="card-subtitle">${Escape(Entry.Context)}</div><div class="card-meta"><span class="category-label"><span class="format-dot ${Entry.Category}"></span>${({project:'Project',cad:'CAD',geometry:'Geometry',document:'Document'})[Entry.Category]}</span><time>${Escape(Entry.Opened)}</time></div><div class="card-open" role="group" aria-label="Open ${Escape(Entry.Title)}">${(() => { const Token = QueryApplication(Entry), Application = Applications[Token]; return `<button type="button" class="preferred" data-launch="${Token}" data-token="${Escape(Entry.Token)}" title="${Escape(Entry.Extension)} opens in ${Application.Title}">${Icon(Application.Mark)}Open in ${Application.Title}</button>`; })()}</div></div></article>`).join('');
}

//------------------------------------------------------------------------------------------------------------------------
//                                                     FORMAT-SPECIFIC PREVIEW
//------------------------------------------------------------------------------------------------------------------------

// What one of this file's own pages is called: a project has levels, an assembly has assemblies, a sketch has sketches.
function QueryViewKinds()
{
    return {project:['Level', 'Levels'], cad:Selected.Extension === '.sketch' ? ['Sketch', 'Sketches'] : ['Assembly', 'Assemblies'], geometry:['View', 'Views'], document:['Page', 'Pages']}[Selected.Category] || ['Page', 'Pages'];
}

function ActivateFile(Token)
{
    Selected = Catalogue.find(Entry => Entry.Token === Token);
    if (!Selected) return;
    PreviewIndex = 0;
    ActiveRevision = 0;
    Query('#RevisionSelect').innerHTML = Selected.Imported ? '<option value="0">Local file</option>' : Selected.Revisions.map((Revision, Index) => `<option value="${Index}">Version ${Selected.Revisions.length-Index}${Index===0 ? ' · Current' : ''}</option>`).join('');
    Query('#RevisionSelect').disabled = !!Selected.Imported;
    Query('#RevisionSelect').setAttribute('aria-label','Preview version');
    DocumentEnabled = Selected.Category === 'document';
    DocumentSheet = 0;
    FormPage = 0;
    Zoom = 100;
    ActiveTab = 'details';
    Query('#Library').hidden = true;
    Query('#Reader').hidden = false;
    Query('#ReaderName').textContent = Selected.Title + Selected.Extension;
    Query('#ReaderFormat').textContent = Selected.Extension;
    // The rail header names what the file's own pages are. A project holds levels; each level is one rail entry with its render, so the
    // count is a count of pages a reader can pick, not a generic "Levels" label over a document mockup.
    // ConstructSequence writes the header: "Levels 3" normally, "Pages 1" while a filter is narrowing the list.
    Query('#RailFilter').value = '';
    ConfigureStarButton();
    ConstructOpenControls();
    ConstructSequence();
    ConstructPreview();
    ConstructInspector();
    Query('#Back').focus();
}
function ConstructSequence()
{
    const Term = (Query('#RailFilter')?.value || '').trim().toLocaleLowerCase();
    const Match = (Text, Detail = '') => !Term || `${Text} ${Detail}`.toLocaleLowerCase().includes(Term);
    // Levels are the file's own pages: a wide screenshot of the level, its name, and the camera the render was taken from.
    const Levels = Selected.Views.map((Title, Index) => ({Index, Title})).filter(({Index, Title}) => Match(Title, `level ${String(Index + 1).padStart(2, '0')}`));
    Query('#PreviewSequence').innerHTML = Levels.map(({Index, Title}) =>
        `<button class="preview-thumb is-level" data-preview="${Index}" aria-current="${!DocumentEnabled && Index === PreviewIndex}">
            ${ConstructLevelShot(Selected, Index)}
            <span><b>${Index + 1}</b>${Escape(Title)}</span>
        </button>`).join('');
    // The markdown pages: the overview of the project, listed under their own heading.
    const Documents = (Selected.Category === 'document' ? [] : [['text', 'Overview.md', 0]]).filter(([, Title]) => Match(Title, 'overview'));
    Query('#DocumentRail').hidden = !Documents.length;
    Query('#DocumentSequence').innerHTML = Documents.map(([Kind, Title, Sheet]) =>
        `<button class="preview-thumb is-document" data-sheet="${Sheet}" aria-current="${DocumentEnabled && DocumentSheet === Sheet}">
            ${ConstructDocumentMiniPage(Kind)}
            <span><b>${Selected.Views.length + 1 + Sheet}</b>${Escape(Title)}</span>
        </button>`).join('');
    // Project settings is the editable page, not a Markdown file: it sits under its own heading so it is not read as part of Overview.md.
    const Settings = QueryProjectDetailsEnabled() && Match('Project settings', 'project details render engine frame rate identity') ? [['form', 'Project settings', 1]] : [];
    Query('#SettingsRail').hidden = !Settings.length;
    Query('#SettingsSequence').innerHTML = Settings.map(([Kind, Title, Sheet]) =>
        `<button class="preview-thumb is-settings" data-sheet="${Sheet}" aria-current="${DocumentEnabled && DocumentSheet === Sheet}">
            ${ConstructDocumentMiniPage(Kind)}
            <span><b>${Selected.Views.length + 1 + Sheet}</b>${Escape(Title)}${FormSheets > 1 ? `<em class="sheet-count">${FormSheets} A4 sheets</em>` : ''}</span>
        </button>`).join('');
    // A filter with no hits says so instead of leaving an empty rail that looks broken.
    const Matches = Levels.length + Documents.length + Settings.length;
    Query('#RailEmpty').hidden = Matches > 0;
    Query('#RailFilterClear').hidden = !Term;
    // While filtering, the header counts what the filter found rather than the levels it left out.
    if (Term)
    {
        Query('#RailTitle').textContent = Matches === 1 ? 'Page' : 'Pages';
        Query('#RailCount').textContent = String(Matches);
        Query('#RailCount').title = `${Matches} of the file's pages match “${Query('#RailFilter').value.trim()}”`;
    }
    else
    {
        const [Singular, Plural] = QueryViewKinds();
        const Total = Selected.Views.length;
        Query('#RailTitle').textContent = Total === 1 ? Singular : Plural;
        Query('#RailCount').textContent = String(Total);
        Query('#RailCount').title = `${Total} ${(Total === 1 ? Singular : Plural).toLowerCase()} in this file`;
    }
}
// A level in the rail is a screenshot of the level, not a page mockup: the render fills a landscape frame and the tile names the
// camera it was taken from. Selecting a tile shows that level's render, so the rail and the page agree.
function ConstructLevelShot(Entry, Index)
{
    const Title = Entry.Views[Index] || '';
    return `<span class="level-shot"><span class="level-shot-frame">${ConstructThumbnail(Entry, Index, ActiveRevision)}</span><span class="level-shot-tag">${Escape(Title === 'UV layout' || Title === 'Metadata' ? Title : `CAM ${String(Index + 1).padStart(2, '0')}`)}</span></span>`;
}

// The document pages in miniature: running head, a title bar, then text lines (Overview.md) or form rows with the icon (Project settings).
function ConstructDocumentMiniPage(Kind)
{
    if (Kind === 'form')
    {
        const Details = QueryProjectDetailsEnabled() ? RetrieveProjectDetails(Selected) : null;
        const Picture = Details?.Project.Icon ? `<img src="${Escape(Details.Project.Icon)}" alt="">` : '';
        return `<span class="mini-page mini-form"><span class="mini-page-head"></span><span class="mini-page-title"></span><span class="mini-form-top"><span class="mini-icon">${Picture}</span><span class="mini-page-lines"><i></i><i></i><i></i></span></span><span class="mini-form-rows">${'<i></i>'.repeat(7)}</span><span class="mini-page-foot"></span></span>`;
    }
    if (Kind === 'text' && Selected.Category !== 'document' && !Selected.Markdown)
    {
        const Details = QueryProjectDetailsEnabled() ? RetrieveProjectDetails(Selected) : null;
        const Picture = Details?.Project.Icon ? `<img src="${Escape(Details.Project.Icon)}" alt="">` : '';
        return `<span class="mini-page mini-overview"><span class="mini-page-head"></span><span class="mini-form-top"><span class="mini-icon">${Picture}</span><span class="mini-page-lines"><i></i><i></i></span></span><span class="mini-glance"><i></i><i></i><i></i><i></i></span>${ConstructThumbnail(Selected,0,ActiveRevision)}<span class="mini-columns"><span class="mini-page-lines"><i></i><i></i><i></i></span><span class="mini-page-lines"><i></i><i></i><i></i></span></span><span class="mini-page-foot"></span></span>`;
    }
    return `<span class="mini-page mini-text"><span class="mini-page-head"></span><span class="mini-page-title"></span><span class="mini-page-lines">${'<i></i>'.repeat(9)}</span><span class="mini-page-foot"></span></span>`;
}
function ConstructCurrentMiniPage()
{
    return DocumentEnabled && Selected.Category !== 'document' ? ConstructDocumentMiniPage(DocumentSheet === 1 ? 'form' : 'text') : ConstructMiniPage(Selected,PreviewIndex);
}
function QueryCurrentPage()
{
    if (Selected.Category === 'document') return 1;
    if (!DocumentEnabled) return PreviewIndex + 1;
    // The Project settings form starts after the levels and Overview.md, and continues one page per A4 sheet.
    if (DocumentSheet === 1) return Selected.Views.length + 2 + Math.max(0, FormPage);
    return Selected.Views.length + 1 + DocumentSheet;
}
// A document page in miniature: running header rule, title lines, the rendered figure, body lines (left rail + inspector).
function ConstructMiniPage(Entry,Index)
{
    return `<span class="mini-page"><span class="mini-page-head"></span><span class="mini-page-title"></span>${ConstructThumbnail(Entry,Index,ActiveRevision)}<span class="mini-page-lines"><i></i><i></i><i></i></span><span class="mini-page-foot"></span></span>`;
}
function QueryPageCount()
{
    // Overview.md is one page; the Project settings form is as many A4 sheets as its sections need.
    return Selected.Category === 'document' ? 1 : Selected.Views.length + 1 + (QueryProjectDetailsEnabled() ? Math.max(1, FormSheets) : 0);
}
//------------------------------------------------------------------------------------------------------------------------
//                                                     A4 PAGINATION · PROJECT DETAILS
//------------------------------------------------------------------------------------------------------------------------
// The Project settings form is a document measured at A4. When its sections do not fit on one sheet the overflow continues on the
// next sheet: each sheet is a real A4 page in a deck, and the fields are moved (not cloned) onto them, so everything stays editable.
const FormSheetContent = 1016;
function QueryFormSheetCount(){ return DocumentEnabled && DocumentSheet === 1 ? Math.max(1, FormSheets) : 0; }
function PaginateProjectForm(Surface)
{
    // Start from the form's own flow every time, so a resize, a zoom or a toggled section re-paginates from scratch. The blocks live
    // inside the deck, so their contents are kept before the deck is dropped, then the form's own order is rebuilt.
    const Owned = [...Surface.querySelectorAll('.paper-block')].flatMap(Block => [...Block.childNodes]);
    Surface.querySelector('.paper-deck')?.remove();
    Surface.append(...Owned);
    // A sheet keeps its A4 height while it is measured, so the deck's own page size does not change the measurement.
    FormPageRoot().classList.remove('is-deck');
    const Nodes = [...Surface.children].filter(Node => !Node.classList.contains('form-saved') && !Node.classList.contains('paper-deck'));
    const Blocks = [];
    for (const Node of Nodes)
    {
        if (Node.classList.contains('form-heading'))
        {
            const Block = document.createElement('section');
            Block.className = 'paper-block';
            Block.dataset.number = Node.querySelector('span')?.textContent || '';
            Block.dataset.section = Node.textContent.replace(Node.querySelector('span')?.textContent || '', '').replace('continued', '').trim();
            Node.before(Block);
            Block.append(Node);
            Blocks.push(Block);
        }
        else if (Blocks.length) Blocks[Blocks.length - 1].append(Node);
        else { const Block = document.createElement('section'); Block.className = 'paper-block is-head'; Node.before(Block); Block.append(Node); Blocks.push(Block); }
    }
    const Zoom = Number(FormPageRoot().style.zoom) || 1;
    // A block's size includes its own margins, because they are part of the flow the sheet has to fit.
    const Measure = Block =>
    {
        const Style = getComputedStyle(Block);
        return Block.getBoundingClientRect().height / Zoom + parseFloat(Style.marginTop || 0) + parseFloat(Style.marginBottom || 0);
    };
    // The room a sheet really has, measured on a real A4 sheet: its A4 height minus its own padding, running head and footer. Measuring
    // (rather than estimating) keeps the packing correct when the head and footer wrap taller on a narrow, scaled-down sheet.
    const Room = MeasureSheetRoom(Surface, Zoom);
    const Heights = Blocks.map(Measure);
    // A section taller than a whole sheet is split at a row boundary into parts that each fit; every part keeps the section's
    // number and title so the continuation is labelled.
    const Flow = [];
    Blocks.forEach((Block, Index) =>
    {
        if (Heights[Index] <= Room) { Flow.push({ Node: Block, Size: Heights[Index] }); return; }
        let Part = null, Filled = 0;
        const Open = () =>
        {
            Part = document.createElement('section');
            Part.className = 'paper-block is-continuation';
            Part.dataset.section = Block.dataset.section;
            Part.dataset.number = Block.dataset.number;
            Filled = 0;
            Flow.push({ Node: Part, Size: 0 });
        };
        for (const Row of [...Block.children])
        {
            const Size = Measure(Row);
            if (!Part || (Filled > 0 && Filled + Size > Room)) { if (Part) Flow[Flow.length - 1].Size = Filled; Open(); }
            Part.append(Row);
            Filled += Size;
        }
        if (Part) Flow[Flow.length - 1].Size = Filled;
        Block.remove();
    });
    const SheetList = [[]];
    let Used = 0;
    Flow.forEach(Item =>
    {
        if (Used > 0 && Used + Item.Size > Room) { SheetList.push([]); Used = 0; }
        SheetList[SheetList.length - 1].push(Item.Node);
        Used += Item.Size;
    });
    const Sheets = SheetList;
    FormSheets = Sheets.length === 1 && Flow.reduce((Sum, Item) => Sum + Item.Size, 0) <= Room ? 1 : Sheets.length;
    Surface.dataset.sheets = String(FormSheets);
    // One sheet keeps the plain document page; more than one becomes a deck of A4 pages with a separator between them.
    FormPageRoot().classList.toggle('is-deck', FormSheets > 1);
    if (FormSheets === 1) { FormPage = 0; ApplyFormChrome(); return; }
    const Deck = document.createElement('div');
    Deck.className = 'paper-deck';
    Sheets.forEach((BlocksOnSheet, Order) =>
    {
        const Page = document.createElement('section');
        Page.className = 'paper-sheet';
        Page.dataset.sheet = String(Order + 1);
        Page.innerHTML = `<header class="page-head"><span class="page-head-left"></span><span class="page-head-right"></span></header><div class="sheet-flow"></div><footer class="page-foot"><span class="page-foot-left"></span><span class="page-foot-number"></span></footer>`;
        const Flow = Page.querySelector('.sheet-flow');
        if (Order && BlocksOnSheet[0]?.classList.contains('is-continuation'))
        {
            const Repeat = document.createElement('h2');
            Repeat.className = 'form-heading is-continued';
            Repeat.innerHTML = `<span>${Escape(BlocksOnSheet[0].dataset.number || '')}</span>${Escape(BlocksOnSheet[0].dataset.section)}<small>continued</small>`;
            Flow.append(Repeat);
        }
        // Fields are moved onto their sheet, so they keep their values and their place in the form.
        BlocksOnSheet.forEach(Block => Flow.append(Block));
        Deck.append(Page);
    });
    Surface.append(Deck);
    FormPage = Math.min(FormPage, FormSheets - 1);
    ApplyFormChrome();
}
function MeasureSheetRoom(Surface, Zoom)
{
    const Probe = document.createElement('section');
    Probe.className = 'paper-sheet is-measuring';
    Probe.setAttribute('aria-hidden', 'true');
    Probe.innerHTML = `<header class="page-head"><span>Running head</span><span>Version 1</span></header><div class="sheet-flow"></div><footer class="page-foot"><span>Frontier · project path</span><span>Page 3 of 5</span></footer>`;
    Surface.append(Probe);
    const Flow = Probe.querySelector('.sheet-flow');
    const Room = Flow.getBoundingClientRect().height / Zoom;
    Probe.remove();
    return Room > 200 ? Room : FormSheetContent;
}
function ApplyFormChrome()
{
    const Pages = [...FormPageRoot().querySelectorAll('.paper-sheet')];
    if (!Pages.length) return;
    Pages.forEach((Page, Order) => {
        const Number = Selected.Views.length + 2 + Order;
        Page.querySelector('.page-head-left').textContent = Query('#PageHeadLeft').textContent;
        Page.querySelector('.page-head-right').textContent = Query('#PageHeadRight').textContent;
        Page.querySelector('.page-foot-left').textContent = Query('#PageFootLeft').textContent;
        Page.querySelector('.page-foot-number').textContent = FormSheets > 1 ? `Project settings, sheet ${Order + 1} of ${FormSheets} · Page ${Number} of ${QueryPageCount()}` : Query('#PageFootNumber').textContent;
        Page.setAttribute('aria-label', `Project settings, sheet ${Order + 1} of ${FormSheets}`);
    });
    FormPageRoot().querySelectorAll('.paper-sheet').forEach((Page, Order) => Page.classList.toggle('is-current', Order === FormPage));
}
function ShowFormSheet(Index)
{
    if (DocumentSheet < 1) { FormPage = 0; return; }
    FormPage = Math.max(0, Math.min(Math.max(1, FormSheets) - 1, Index));
    ApplyFormChrome();
    if (FormSheetFocus) FormPageRoot().querySelector(`.paper-sheet[data-sheet="${FormPage + 1}"]`)?.scrollIntoView({ block: 'start' });
    FormSheetFocus = false;
}
let FormSheetFocus = false;
function ConstructPageChrome()
{
    // Running header / footer and the facts table printed on the page, like a PDF export of the project.
    const Version = Selected.Revisions.length-ActiveRevision;
    const Page = QueryCurrentPage();
    const Form = DocumentEnabled && DocumentSheet === 1;
    Query('#PaperPage').classList.toggle('is-document',DocumentEnabled);
    Query('#PaperPage').classList.toggle('is-form',Form);
    // Only a paginated form uses the deck; every other page keeps the ordinary A4 sheet.
    Query('#PaperPage').classList.toggle('is-deck', Form && FormSheets > 1);
    Query('#PageHeadLeft').textContent = DocumentEnabled && Selected.Category !== 'document' ? `${Selected.Title} · ${Form ? 'Project settings' : 'Overview.md'}` : Selected.Title + Selected.Extension;
    Query('#PageHeadRight').textContent = Selected.Imported ? 'Local file' : `Version ${Version}${ActiveRevision===0 ? ' · Current' : ''}`;
    Query('#PageFootLeft').textContent = `${Applications[QueryApplication(Selected)].Title} · ${Selected.Path || 'Local selection'}`;
    Query('#PageFootNumber').textContent = `Page ${Page} of ${QueryPageCount()}`;
    // A paginated form reports the whole run (pages 3–5 of 5), so the reader knows the form is three sheets.
    const LastPage = Selected.Views.length + 1 + Math.max(1, FormSheets);
    Query('#PreviewIndex').textContent = Form && FormSheets > 1 && FormPage === 0 ? `${Page}–${LastPage} / ${QueryPageCount()}` : `${Page} / ${QueryPageCount()}`;
    const Facts = [
        ['Format', Selected.Extension],
        [Query('#RailTitle').textContent, String(Selected.Views.length)],
        ['Version', Selected.Imported ? 'Local file' : `${Version} of ${Selected.Revisions.length}`],
        ['Opens in', Applications[QueryApplication(Selected)].Title],
        ['Last opened', Selected.Opened || '—']
    ];
    const Sheet=Query('#InspectorContent .detail-page');
    if (Sheet) Sheet.innerHTML=`${ConstructCurrentMiniPage()}<small>${FormSheets > 1 && Form ? `Sheet ${FormPage + 1} of ${FormSheets}` : `Page ${Page} of ${QueryPageCount()}`}</small>`;
    Query('#PageFacts').innerHTML = Facts.map(([Term,Detail]) => `<dt>${Escape(Term)}</dt><dd>${Escape(Detail)}</dd>`).join('');
}
function ConstructMarkdown(Text)
{
    // 📝 Render a deliberately small safe Markdown subset. Raw HTML and external/embedded resources are never executed.
    return Text.slice(0, 262144).split(/\n\s*\n/).map(Paragraph => {
        if (Paragraph.startsWith('# ')) return `<h1>${Escape(Paragraph.slice(2))}</h1>`;
        if (Paragraph.startsWith('## ')) return `<h2>${Escape(Paragraph.slice(3))}</h2>`;
        return `<p>${Escape(Paragraph)}</p>`;
    }).join('');
}
function ConstructPreview()
{
    const Title = DocumentEnabled ? (Selected.Category === 'document' ? Selected.Title : DocumentSheet === 1 ? 'Project settings' : 'Overview.md') : Selected.Views[PreviewIndex];
    const [Singular] = QueryViewKinds();
    // The eyebrow names one page, so it stays singular even when the rail header is plural ("Levels 3" · "LEVEL 02").
    Query('#PreviewEyebrow').textContent = DocumentEnabled ? 'DOCUMENT' : `${Singular.toUpperCase()} ${String(PreviewIndex+1).padStart(2,'0')} · VERSION ${Selected.Revisions.length-ActiveRevision}`;
    Query('#PreviewTitle').textContent = Title;
    Query('#PreviewIndex').textContent = DocumentEnabled ? 'Document' : `${PreviewIndex+1} / ${Selected.Views.length}`;
    Query('#PreviewMode').textContent = Selected.Imported ? (Selected.ImageURL ? 'Local image' : Selected.Markdown ? 'Local Markdown' : 'Native preview not connected') : 'Reference WebGL 2';
    Query('#PreviewDescription').textContent = DocumentEnabled ? 'Markdown · read-only preview' : Selected.Description;
    Query('#PreviewBottom').textContent = Selected.Imported ? 'Your original file is unchanged' : `Sample · version ${Selected.Revisions.length-ActiveRevision}`;
    Query('#PreviewResolution').textContent = Selected.Imported ? 'Local file' : 'Drag to orbit · scroll to zoom';
    if(DocumentEnabled){Query('#PreviewMode').textContent='Markdown';Query('#PreviewResolution').textContent='A4 · 210 × 297 mm';}
    const Canvas=Query('#PreviewCanvas');Canvas.innerHTML='';Canvas.classList.toggle('document-canvas',DocumentEnabled);
    if (DocumentEnabled && DocumentSheet === 1)
    {
        FormSheets = 0;
        ConstructProjectDetails(Canvas);
        Query('#PreviewBottom').textContent = 'Project settings · kept as you type';
    }
    else if (DocumentEnabled && Selected.Category !== 'document' && !Selected.Markdown)
    {
        ConstructOverviewPage(Canvas);
    }
    else if (DocumentEnabled)
    {
        const Text=Selected.Markdown || `# ${Selected.Title}\n\n${Selected.Description}\n\n## Preview sequence\n\n${Selected.Views.map((Name,Index)=>`${Index+1}. ${Name}`).join('\n')}\n\n## Revision ${Selected.Revisions.length-ActiveRevision}\n\n${Selected.Revisions[ActiveRevision] || 'Local document'}\n\n## Preview\n\nThe image below is captured from the same WebGL renderer as the live review. Sample revisions are browser fixtures, not an on-disk history archive.${QueryProjectDetailsEnabled() ? '\n\n## Project settings\n\nThe next page holds the identity and icon, the render engine and frame rate, online services and the terms and conditions. Packaging reads it from Content/Project.json.' : ''}`;
        Canvas.innerHTML=`<article class="document-page">${ConstructMarkdown(Text)}${Selected.Imported ? '' : ConstructThumbnail(Selected,0,ActiveRevision)}</article>`;
    }
    else if (Selected.Blank)
    {
        // A new project has no render yet, so its page shows the picture placeholder and what happens next, not an empty frame.
        Canvas.innerHTML=`<div class="blank-page">
            <span class="blank-art">${Icon('image')}<small>No scene render yet</small></span>
            <div class="blank-copy">
                <span class="eyebrow">BLANK PROJECT · ${Escape(Selected.Extension)}</span>
                <h3>${Escape(Selected.Title)}</h3>
                <p>A blank scene with no sample content. ${Escape(Applications[QueryApplication(Selected)].Title)} opens it with an empty level, a default camera and the studio light rig.</p>
                <ol class="blank-steps">
                    <li><b>Add a level</b><span>Frontier opens an empty level; the first render fills this page.</span></li>
                    <li><b>Set the build</b><span>Engine, frame rate and resolution live on the Project settings page.</span></li>
                    <li><b>Save as .projectspace</b><span>Saving to disk is part of the native editor, not this browser.</span></li>
                </ol>
            </div>
        </div>`;
    }
    else if (Selected.Imported)
    {
        Canvas.innerHTML=Selected.ImageURL ? `<img class="artwork" src="${Escape(Selected.ImageURL)}" alt="Local image preview">` : `<div class="metadata-view">${Icon('file')}<h3>${Escape(Selected.Title+Selected.Extension)}</h3><p>This file was selected from your device. Native decoding is not connected.</p><span class="local-chip">${Escape(Selected.ByteCount.toLocaleString())} bytes · original unchanged</span></div>`;
    }
    else
    {
        try
        {
            if (!LiveRenderer)
            {
                LiveRenderer=new ReferencePreview(document.createElement('canvas'));
                let CaptureDelay;
                LiveRenderer.AttachNavigation(()=>{clearTimeout(CaptureDelay);CaptureDelay=setTimeout(CaptureCurrentPreview,140);});
                LiveRenderer.OnFailure=Message=>ConfigureRenderFailure(Message);
            }
            LiveRenderer.Configure(PreviewConfiguration(Selected,PreviewIndex,ActiveRevision));
            const Statistics=LiveRenderer.QueryStatistics();
            if (Title==='UV layout')
            {
                const UV=LiveRenderer.ConstructUV();UV.className='actual-uv';Canvas.append(UV);
                Query('#PreviewResolution').textContent='Generated cylindrical UV · actual vertices';
            }
            else if (Title==='Metadata')
            {
                Canvas.innerHTML=`<div class="metadata-view"><span class="eyebrow">RENDERED GEOMETRY · VERSION ${Selected.Revisions.length-ActiveRevision}</span><h3>${Escape(Selected.Title)}</h3><pre>${Escape(JSON.stringify(Statistics,null,2))}</pre></div>`;
            }
            else
            {
                const Surface=document.createElement('div');Surface.className='live-preview';
                LiveRenderer.Canvas.className='render-canvas';LiveRenderer.Canvas.setAttribute('aria-label','Live reference renderer. Drag to orbit, Shift-drag to pan, scroll to zoom, Home to reset.');Surface.append(LiveRenderer.Canvas);Canvas.append(Surface);
                const Controls=document.createElement('div');Controls.className='render-controls';Controls.innerHTML=`<label>View <select id="RenderChannel"><option value="0">Lit · EON / GGX</option><option value="5">CAD contours</option><option value="1">Albedo</option><option value="2">Specular</option><option value="3">Metallic</option><option value="4">Roughness</option></select></label><button id="CaptureThumbnail">Capture thumbnail</button><span>${Statistics.Triangles.toLocaleString()} triangles</span>`;Surface.append(Controls);
                Query('#RenderChannel').value=String(LiveRenderer.Configuration.Channel);
                Query('#RenderChannel').onchange=Event=>{LiveRenderer.Configuration.Channel=Number(Event.target.value);LiveRenderer.Refresh();CaptureCurrentPreview();};
                Query('#CaptureThumbnail').onclick=()=>{CaptureCurrentPreview();Notify('Thumbnail captured from the current rendered view.');};
                LiveRenderer.Refresh();
                requestAnimationFrame(()=>{if(!Canvas.contains(Surface))return;LiveRenderer.Refresh();CaptureCurrentPreview();});
            }
        }
        catch(Failure){ConfigureRenderFailure(Failure.message);}
    }
    Zoom=100;
    ConstructPageChrome();
    ConfigurePaperScale(100);
    // The overview is measured after it is laid out and after the sheet is fitted to the desk.
    if (DocumentEnabled && DocumentSheet === 0) requestAnimationFrame(() => FitOverviewPage());
    ConstructSequence();
    // Measure the form after layout (and after the sheet is scaled) so the A4 overflow becomes extra sheets, not a cut-off page.
    if (DocumentEnabled && DocumentSheet === 1) requestAnimationFrame(() => requestAnimationFrame(() => {
        const Surface = Query('#PreviewCanvas .project-form');
        if (!Surface) return;
        PaginateProjectForm(Surface);
        FormPage = Math.max(0, Math.min(FormPage, FormSheets - 1));
        ShowFormSheet(FormPage);
        ConstructSequence();
        ConstructPageChrome();
    }));
    Query('#Previous').disabled=QueryPageCount()<=1;
    Query('#Next').disabled=QueryPageCount()<=1;
}
function ConfigureRenderFailure(Message)
{
    Query('#PreviewCanvas').innerHTML=`<div class="render-failure"><strong>Rendered preview unavailable</strong><p>${Escape(Message)}</p><p>No illustration has been substituted.</p></div>`;
    Query('#PreviewMode').textContent='Renderer unavailable';
}
function ConfigureZoom(Amount)
{
    Zoom = Math.max(50, Math.min(200, Amount));
    Query('#ZoomReset').textContent = Zoom+'%';
    // The zoom scales the whole sheet, like a PDF viewer; the live figure re-renders once at the new size.
    ConfigurePaperScale(Zoom);
    if (LiveRenderer && Query('#PreviewCanvas').contains(LiveRenderer.Canvas)) requestAnimationFrame(()=>LiveRenderer.Refresh());
}
function QueryNotes()
{
    return [...(Selected.Notes || []).map(Note => ({Author:Note[0],Initial:Note[1],Text:Note[2],Time:Note[3],Sample:true})), ...(Array.isArray(LocalNotes[Selected.Token]) ? LocalNotes[Selected.Token] : [])];
}
function ConstructInspector()
{
    document.querySelectorAll('[data-tab]').forEach(Button => Button.setAttribute('aria-selected', String(Button.dataset.tab === ActiveTab)));
    Query('#CommentCount').textContent = QueryNotes().length || '';
    Query('#CommentForm').hidden = ActiveTab !== 'comments';
    const Surface = Query('#InspectorContent');
    if (ActiveTab === 'details')
    {
        Surface.innerHTML = `<div class="pz-heading"><span class="pz-breadcrumbs">Inspector / ${Escape(FormatTitles[Selected.Category] || 'Files')}</span><h2>${Escape(Selected.Title)}</h2><p>${Escape(Selected.Extension)} · ${Selected.Imported ? 'Selected from your device' : 'Sample file · local workspace'}</p></div><div class="detail-hero detail-page">${ConstructCurrentMiniPage()}<small>Page ${QueryCurrentPage()} of ${QueryPageCount()}</small></div>${ConstructOpenWithCard(Selected)}<section class="pz-card" data-card="Details"><h3>${Icon('file')}Details</h3><p class="pz-card-text">${Escape(Selected.Description)}</p><div class="detail-list"><span>Workspace</span><strong>${({project:'Game project',cad:'Drafting / CAD',geometry:'Geometry',document:'Document'})[Selected.Category]}</strong><span>${Selected.Category === 'project' ? 'Levels' : Selected.Category === 'cad' ? 'Assemblies / sketches' : 'Preview views'}</span><strong>${Selected.Views.length}</strong><span>Last opened</span><strong>${Escape(Selected.Opened)}</strong><span>Storage</span><strong>${Selected.Imported ? 'Local file selection' : 'Sample location'}</strong></div></section><section class="pz-card" data-card="Location"><h3>${Icon('folder')}Location</h3><div class="source-path">${Escape(Selected.Path)}</div><span class="local-chip">${Selected.Imported ? 'Read-only · native decoder pending' : 'Sample file · read-only'}</span></section>`;
    }
    else if (ActiveTab === 'comments')
    {
        const Notes = QueryNotes();
        Surface.innerHTML = `<div class="comment-context">FILE NOTES · ${Notes.some(Note => Note.Sample) ? 'SAMPLE THREAD + YOUR LOCAL NOTES' : 'BROWSER-LOCAL ONLY'}</div>` + (Notes.length ? Notes.map(Note => `<article class="comment"><span class="comment-avatar">${Escape(Note.Initial)}</span><div><h4>${Escape(Note.Author)}${Note.Sample ? ' · sample' : ' · you'}</h4><time>${Escape(Note.Time)}</time><p>${Escape(Note.Text)}</p></div></article>`).join('') : '<p>No notes yet. Add the first thought below.</p>');
    }
    else
    {
        Surface.innerHTML = '<div class="comment-context">'+(Selected.Imported ? 'NO NATIVE HISTORY CONNECTED' : 'SAMPLE VERSION HISTORY · READ-ONLY')+'</div>' + (!Selected.Imported ? Selected.Revisions.map((Revision, Index) => `<button type="button" data-revision="${Index}" aria-pressed="${ActiveRevision===Index}" class="revision ${Index === 0 ? 'current' : ''} ${ActiveRevision===Index ? 'selected-revision' : ''}"><strong>Version ${Selected.Revisions.length-Index}</strong><small>${Index === 0 ? 'Today' : Index === 1 ? 'October 15, 2026' : 'October 12, 2026'} · Sample revision</small><p>${Escape(Revision)}</p>${ConstructThumbnail(Selected,0,Index)}</button>`).join('') : '<p>The native history archive has not been read. No revisions have been invented for this file.</p>') + '<span class="local-chip">Select a version to review it · restoring disk files is not connected</span>';
    }
}

//------------------------------------------------------------------------------------------------------------------------
//                                                     LOCAL FILE ACCESS AND EVENTS
//------------------------------------------------------------------------------------------------------------------------

async function AttachFiles(Files)
{
    let Attached = 0;
    for (const File of [...Files].slice(0,200))
    {
        const Extension = '.'+(File.name.split('.').pop() || '').toLowerCase();
        const Category = ['.project','.projectspace','.scene'].includes(Extension) ? 'project' : ['.assembly','.sketch'].includes(Extension) ? 'cad' : ['.geometry','.geometryspace','.png','.jpg','.jpeg','.webp'].includes(Extension) ? 'geometry' : Extension === '.md' ? 'document' : null;
        if (!Category) continue;
        if (File.size > 100 * 1024 * 1024) { Notify('Files over 100 MiB are not loaded by this design prototype.'); continue; }
        const Token = 'local-'+Date.now()+'-'+Attached;
        const Entry = {Token,Title:File.name.slice(0,-Extension.length),Extension,Category,Imported:true,Description:'A local file selected for a read-only browser preview.',Context:'Local file · read-only',Opened:'Just now',Path:File.webkitRelativePath || File.name,ByteCount:File.size,Views:[Category === 'project' ? 'Project preview' : Category === 'cad' ? 'CAD preview' : Category === 'document' ? 'Document' : 'Geometry preview'],Notes:[],Revisions:[]};
        if (['.png','.jpg','.jpeg','.webp'].includes(Extension)) { Entry.ImageURL = URL.createObjectURL(File); ObjectURLs.push(Entry.ImageURL); Entry.Views=['Image']; }
        if (Extension === '.md') { if (File.size > 262144) { Notify('Markdown preview is limited to 256 KiB.'); continue; } Entry.Markdown = await File.text(); }
        Catalogue.unshift(Entry); Attached++;
    }
    ActiveFilter = 'all'; Query('#Search').value = '';
    document.querySelectorAll('[data-filter]').forEach(Button => Button.classList.toggle('active',Button.dataset.filter === 'all'));
    ConstructCatalogue();
    if (Attached === 1) ActivateFile(Catalogue[0].Token);
    Notify(Attached ? `${Attached} local file${Attached > 1 ? 's' : ''} attached. Absolute paths are hidden by your browser; native project decoding is not connected.` : 'No supported files found. Choose .project, .assembly, .sketch, geometry, Markdown or image files.');
}
function ReturnLibrary()
{
    Query('#LibraryThemeSlot').append(Query('#ThemeControl'));
    Query('#Library').hidden = false; Query('#Reader').hidden = true; Selected = null; ConstructCatalogue(); Query('#Browse').focus();
}
Query('#Theme').addEventListener('change', Event => ConfigureTheme(Event.target.value));
Query('#Browse').onclick = Query('#BrowseRail').onclick = () => Query('#FilePicker').click();
Query('#BrowseFolder').onclick = () => Query('#FolderPicker').click();
Query('#FilePicker').onchange = async Event => { await AttachFiles(Event.target.files); Event.target.value=''; };
Query('#FolderPicker').onchange = async Event => { await AttachFiles(Event.target.files); Event.target.value=''; };
Query('#Back').onclick = ReturnLibrary;
Query('#Search').oninput = Query('#Sort').onchange = ConstructCatalogue;
Query('#ClearSearch').onclick = () => { Query('#Search').value=''; ConstructCatalogue(); };
document.querySelectorAll('[data-filter]').forEach(Button => Button.onclick = () => { ActiveFilter=Button.dataset.filter; document.querySelectorAll('[data-filter]').forEach(Other => Other.classList.toggle('active',Other===Button)); ConstructCatalogue(); });
Query('#Cards').onclick = Event => { const Star = Event.target.closest('[data-star]'); const Launch = Event.target.closest('[data-launch]'); const Open = Event.target.closest('[data-open]'); if (Star) ToggleStar(Star.dataset.star); else if (Launch) LaunchApplication(Catalogue.find(Entry => Entry.Token === Launch.dataset.token), Launch.dataset.launch); else if (Open) ActivateFile(Open.dataset.open); };
for (const Surface of ['#LibraryOpenWith','#InspectorContent'])
    Query(Surface).addEventListener('click', Event => {
        const Choice = Event.target.closest('[data-application]');
        if (Choice) {
            // The owner is fixed by the format: the owning chip opens the file, the other one explains the binding.
            if (Choice.getAttribute('aria-checked') === 'true') { if (Selected) LaunchApplication(Selected, Choice.dataset.application); }
            else ExplainBinding(Choice.dataset.category);
            return;
        }
        if (Event.target.closest('[data-launch-selected]') && Selected) LaunchApplication(Selected, QueryApplication(Selected));
    });
Query('#PreviewSequence').onclick = Event => { const Button=Event.target.closest('[data-preview]'); if (Button) { PreviewIndex=Number(Button.dataset.preview);DocumentEnabled=false;ConstructPreview(); } };
// The rail filter narrows the page list as it is typed; it never changes what the reader is showing.
Query('#RailFilter').oninput = () => ConstructSequence();
Query('#RailFilterClear').onclick = () => { Query('#RailFilter').value = ''; ConstructSequence(); Query('#RailFilter').focus(); };
Query('#RailFilter').addEventListener('keydown', Event => { if (Event.key === 'Escape') { Event.stopPropagation(); Query('#RailFilter').value = ''; ConstructSequence(); } });
// Both rail groups of document pages (Overview.md, Project settings) select themselves the same way.
const SelectSheet = Event => { const Button=Event.target.closest('[data-sheet]'); if (!Button) return; const Sheet=Number(Button.dataset.sheet); DocumentEnabled=true;DocumentSheet=Sheet;FormPage=0;ConstructPreview();ConstructInspector(); };
Query('#DocumentSequence').onclick = SelectSheet;
Query('#SettingsSequence').onclick = SelectSheet;
function ConfigurePage(Page)
{
    if (Selected.Category === 'document') return;
    const Count=QueryPageCount();
    const Wrapped=((Page%Count)+Count)%Count;
    const WasForm = DocumentEnabled && DocumentSheet === 1;
    if (WasForm && Selected.Category !== 'document')
    {
        // The form is a deck of A4 sheets: page 3 is sheet 1, page 4 sheet 2… A step past the last sheet leaves the form and
        // cycles to the first level, exactly like a step past the last level.
        const Next = FormPage + (Page >= QueryCurrentPage() ? 1 : -1);
        if (Next >= 0 && Next < FormSheets)
        {
            FormSheetFocus = true;
            DocumentEnabled = true;
            FormPage = Next;
            ConstructPreview();
            return;
        }
        if (Next < 0) { DocumentEnabled = false; DocumentSheet = 0; PreviewIndex = Selected.Views.length - 1; FormPage = 0; ConstructPreview(); return; }
        DocumentEnabled = false; DocumentSheet = 0; PreviewIndex = 0; FormPage = 0; ConstructPreview(); return;
    }
    DocumentEnabled=Wrapped>=Selected.Views.length;
    if(DocumentEnabled)DocumentSheet=Wrapped-Selected.Views.length;
    else PreviewIndex=Wrapped;
    FormPage = 0;
    ConstructPreview();
}
Query('#Previous').onclick = () => ConfigurePage(QueryCurrentPage()-2);
Query('#Next').onclick = () => ConfigurePage(QueryCurrentPage());
Query('#ZoomIn').onclick = () => ConfigureZoom(Zoom+25);
Query('#ZoomOut').onclick = () => ConfigureZoom(Zoom-25);
Query('#ZoomReset').onclick = Query('#Fit').onclick = () => ConfigureZoom(100);
Query('#StarReader').onclick = () => ToggleStar(Selected.Token);
document.querySelectorAll('[data-tab]').forEach(Button => Button.onclick = () => { ActiveTab=Button.dataset.tab;ConstructInspector(); });
Query('#InspectorContent').addEventListener('click',Event=>{const Button=Event.target.closest('[data-revision]');if(Button) ConfigureRevision(Number(Button.dataset.revision));});
Query('#RevisionSelect').onchange=Event=>ConfigureRevision(Number(Event.target.value));
Query('#CommentForm').onsubmit = Event => { Event.preventDefault();const Text=Query('#CommentText').value.trim();if (!Text) return; if (!Array.isArray(LocalNotes[Selected.Token])) LocalNotes[Selected.Token]=[];LocalNotes[Selected.Token].push({Author:'You',Initial:'Y',Text:Text.slice(0,2000),Time:'Just now',Sample:false});PersistPreference('frontier.prototype.browser.notes',LocalNotes);Query('#CommentText').value='';ConstructInspector();Notify('Note saved in this browser. It has not been written to a project file.'); };
Query('#OpenEditor').onclick = () => LaunchApplication(Selected, QueryApplication(Selected));
Query('#NewProject').onclick = () => ActivateFile(CreateProject().Token);
Query('#CloseDialog').onclick = Query('#ReturnPreview').onclick = () => Query('#LaunchDialog').close();
document.addEventListener('keydown', Event => { if (Event.target.tagName==='CANVAS' || ['INPUT','TEXTAREA','SELECT'].includes(Event.target.tagName) || Query('#LaunchDialog').open) return;if (Event.key==='/' && !Query('#Library').hidden) { Event.preventDefault();Query('#Search').focus(); } if (Event.key==='Escape' && !Query('#Reader').hidden) ReturnLibrary();if (Selected && Event.key==='ArrowRight') Query('#Next').click();if (Selected && Event.key==='ArrowLeft') Query('#Previous').click(); });
window.addEventListener('beforeunload', () => ObjectURLs.forEach(URLToReclaim => URL.revokeObjectURL(URLToReclaim)));

//------------------------------------------------------------------------------------------------------------------------
//                                                     RENDERED SNAPSHOTS AND VERSION SELECTION
//------------------------------------------------------------------------------------------------------------------------

// 🧩 Thumbnails follow the file format, not the page that happens to be open:
//   · CAD (.assembly, .sketch) prints CAD contours — the drafting view is how a part is recognised in the rail;
//   · a .projectspace shows its captured project thumbnail;
//   · anything with no picture at all (a blank project, an undecoded local file, a lost render) shows the image icon instead.
function PreviewConfiguration(Entry,Index,Revision)
{
    const Title=Entry.Views[Index] || '';
    return {Category:Entry.Category,View:Index,Revision,Sketch:Entry.Extension==='.sketch'||Title.includes('Sketch'),
            Channel:Title==='Texture' ? 1 : Entry.Category==='cad' ? 5 : 0,HiddenEdges:Entry.Category==='cad',
            Camera:Entry.Angle ? {Azimuth:Entry.Angle + Index * -.42} : undefined};
}
// The contours a CAD file is recognised by, regardless of which view its page is showing.
function ThumbnailConfiguration(Entry,Index,Revision)
{
    const Configuration=PreviewConfiguration(Entry,Index,Revision);
    if(Entry.Category==='cad'){Configuration.Channel=5;Configuration.HiddenEdges=true;}
    return Configuration;
}
function QueryThumbnailPicture(Entry,Index,Revision)
{
    // A project's own thumbnail wins; the captured render of its first view stands in when no thumbnail was taken.
    if(Entry.Thumbnail)return Entry.Thumbnail;
    return SnapshotCache.get(SnapshotKey(Entry,Index,Revision));
}
function ConstructImagePlaceholder(Label)
{
    return `<span class="thumb-art thumb-missing" aria-hidden="true">${Icon('image')}</span>${Label ? `<span class="thumb-missing-label">${Escape(Label)}</span>` : ''}`;
}
function SnapshotKey(Entry,Index,Revision){return `${Entry.Token}:${Revision}:${Index}`;}
function ConstructThumbnail(Entry,Index,Revision)
{
    if(Entry.Blank)return ConstructImagePlaceholder('No thumbnail');
    if(Entry.Imported)return Entry.ImageURL ? `<img src="${Escape(Entry.ImageURL)}" alt="Local image preview">` : ConstructImagePlaceholder('No thumbnail');
    const Key=SnapshotKey(Entry,Index,Revision),URI=QueryThumbnailPicture(Entry,Index,Revision);
    if(!URI&&!SnapshotFailure){SnapshotJobs.set(Key,{Entry,Index,Revision});QueueSnapshots();}
    if(!URI&&SnapshotFailure)return ConstructImagePlaceholder('No thumbnail');
    // The channel is stamped on the frame so the contour thumbnails can be told apart from the lit ones.
    return `<span class="rendered-thumbnail" data-snapshot="${Escape(Key)}" data-channel="${ThumbnailConfiguration(Entry,Index,Revision).Channel}">${URI ? `<img src="${URI}" alt="${Escape(Entry.Category==='cad' ? `CAD contours of ${Entry.Title}` : `Rendered ${Entry.Views[Index]}`)}, version ${Entry.Revisions.length-Revision}">` : `<span class="render-pending">Rendering preview…</span>`}</span>`;
}
function ApplySnapshot(Key,URI)
{
    SnapshotCache.set(Key,URI);
    document.querySelectorAll('[data-snapshot]').forEach(Surface=>{if(Surface.dataset.snapshot===Key)Surface.innerHTML=`<img src="${URI}" alt="Captured rendered preview">`;});
}
function QueueSnapshots()
{
    if(SnapshotPending)return;
    SnapshotPending=true;
    requestAnimationFrame(()=>{
        SnapshotPending=false;
        const Pending=SnapshotJobs.entries().next();if(Pending.done||SnapshotFailure)return;
        const [Key,{Entry,Index,Revision}]=Pending.value;SnapshotJobs.delete(Key);
        if(!SnapshotCache.has(Key))try
        {
            if(!ThumbnailRenderer)ThumbnailRenderer=new ReferencePreview(document.createElement('canvas'));
            ThumbnailRenderer.Configure(ThumbnailConfiguration(Entry,Index,Revision));
            const URI=Entry.Views[Index]==='UV layout' ? ThumbnailRenderer.ConstructUV(384,246).toDataURL('image/png') : ThumbnailRenderer.Capture();
            ApplySnapshot(Key,URI);
        }
        catch(Failure)
        {
            SnapshotFailure=Failure.message;
            // No renderer means no picture, so every empty frame becomes the image icon rather than an error string.
            document.querySelectorAll('[data-snapshot]').forEach(Surface=>Surface.innerHTML=ConstructImagePlaceholder('No thumbnail'));
            console.warn(Failure.message);
        }
        if(SnapshotJobs.size&&!SnapshotFailure)QueueSnapshots();
    });
}
function CaptureCurrentPreview()
{
    if(!Selected||Selected.Imported||DocumentEnabled||!LiveRenderer||!Query('#PreviewCanvas').contains(LiveRenderer.Canvas))return;
    try{ApplySnapshot(SnapshotKey(Selected,PreviewIndex,ActiveRevision),LiveRenderer.Canvas.toDataURL('image/png'));}
    catch(Failure){Notify('Thumbnail capture failed: '+Failure.message);}
}
function ConfigureRevision(Index)
{
    if(!Selected||Selected.Imported||Index<0||Index>=Selected.Revisions.length)return;
    ActiveRevision=Index;Query('#RevisionSelect').value=String(Index);
    ConstructPreview();ConstructInspector();
}
ConfigureTheme(Theme);
ConstructCatalogue();
ConstructLibraryOpenWith();


//------------------------------------------------------------------------------------------------------------------------
//                                                     STABLE PANEL COLLAPSE
//------------------------------------------------------------------------------------------------------------------------

let PaneSettle=0;
function ConfigurePanelCollapse(Side, Collapsed)
{
    if (document.body.classList.contains(Side+'-collapsed')!==Collapsed)
    {
        // The live figure keeps its last frame (stretched) while the columns ease, then renders once at the final size.
        document.body.classList.add('pane-animating');
        clearTimeout(PaneSettle);
        PaneSettle=setTimeout(()=>{document.body.classList.remove('pane-animating');if(!Query('#Reader').hidden)ConfigurePaperScale(Zoom);if(LiveRenderer)LiveRenderer.Refresh();},380);
    }
    document.body.classList.toggle(Side+'-collapsed',Collapsed);
    document.querySelectorAll('[data-collapse="'+Side+'"]').forEach(Button=>{
        Button.setAttribute('aria-expanded',String(!Collapsed));
        Button.setAttribute('aria-label',(Collapsed?'Expand ':'Collapse ')+Side+' panel');
        Button.title=Button.getAttribute('aria-label');
        // The toggle is an icon, not a text glyph: a chevron points to where the pane will move.
        const Pointing = Side==='left' ? (Collapsed?'chevron-right':'chevron-left') : (Collapsed?'chevron-left':'chevron-right');
        Button.innerHTML=`<svg class="icon" aria-hidden="true"><use href="#${Pointing}"/></svg>`;
    });
}
document.querySelectorAll('[data-collapse]').forEach(Button=>Button.onclick=()=>{
    const Side=Button.dataset.collapse;
    const Collapsed=!document.body.classList.contains(Side+'-collapsed');
    if (!Collapsed && innerWidth<700) ConfigurePanelCollapse(Side==='left'?'right':'left',true);
    ConfigurePanelCollapse(Side,Collapsed);
});
ConfigurePanelCollapse('left',innerWidth<600);
ConfigurePanelCollapse('right',innerWidth<1000);

window.addEventListener('resize',()=>{if(innerWidth<600)ConfigurePanelCollapse('left',true);if(innerWidth<1000)ConfigurePanelCollapse('right',true);});


//------------------------------------------------------------------------------------------------------------------------
//                                                     DRAGGABLE PANEL EDGES
//------------------------------------------------------------------------------------------------------------------------

// Each side pane gets a drag handle on its inner edge. Dragging resizes the open width (kept under browser-local
// frontier.browser.paneWidths); dragging a pane narrower than PaneCollapseSnap collapses it, dragging a collapsed rail out
// reopens it, double-click restores the default width and the arrow keys nudge by 16 px.
const PaneLimits={
    left:{Minimum:160,Maximum:380,Default:204,Variable:'--rail-open-width'},
    right:{Minimum:240,Maximum:520,Default:302,Variable:'--inspector-open-width'}
};
const PaneCollapseSnap=112;
const PaneWidthKey='frontier.browser.paneWidths';
const PaneWidths=Object.assign({left:204,right:302},JSON.parse(localStorage.getItem(PaneWidthKey)||'{}'));

function ConfigurePaneWidth(Side, Width)
{
    const Limit=PaneLimits[Side];
    const Other=Side==='left'?'right':'left';
    const OtherWidth=document.body.classList.contains(Other+'-collapsed')?44:PaneWidths[Other];
    const Ceiling=Math.max(Limit.Minimum,Math.min(Limit.Maximum,innerWidth-OtherWidth-320));
    PaneWidths[Side]=Math.round(Math.min(Ceiling,Math.max(Limit.Minimum,Width)));
    document.documentElement.style.setProperty(Limit.Variable,PaneWidths[Side]+'px');
    return PaneWidths[Side];
}

function RetainPaneWidths()
{
    localStorage.setItem(PaneWidthKey,JSON.stringify(PaneWidths));
}

function ConstructPaneResizer(Pane, Side)
{
    const Handle=document.createElement('div');
    Handle.className='pane-resizer';
    Handle.dataset.resize=Side;
    Handle.tabIndex=0;
    Handle.setAttribute('role','separator');
    Handle.setAttribute('aria-orientation','vertical');
    Handle.setAttribute('aria-label','Resize '+Side+' panel');
    Handle.title='Drag to resize · double-click to reset';
    Pane.append(Handle);

    let StartX=0, StartWidth=0, OpenWidth=0;
    Handle.addEventListener('pointerdown',Event=>{
        if (Event.button!==0) return;
        Event.preventDefault();
        Handle.setPointerCapture(Event.pointerId);
        StartX=Event.clientX;
        StartWidth=document.body.classList.contains(Side+'-collapsed')?44:PaneWidths[Side];
        OpenWidth=PaneWidths[Side];
        Handle.classList.add('dragging');
        document.body.classList.add('pane-resizing');
    });
    Handle.addEventListener('pointermove',Event=>{
        if (!Handle.hasPointerCapture(Event.pointerId)) return;
        const Delta=Event.clientX-StartX;
        const Wanted=Side==='left'?StartWidth+Delta:StartWidth-Delta;
        const Collapsed=document.body.classList.contains(Side+'-collapsed');
        if (Wanted<PaneCollapseSnap)
        {
            // Snap shut but remember the width the pane had when the drag began, so reopening restores it.
            if (!Collapsed) ConfigurePanelCollapse(Side,true);
            ConfigurePaneWidth(Side,OpenWidth);
            return;
        }
        ConfigurePaneWidth(Side,Wanted);
        if (Collapsed) ConfigurePanelCollapse(Side,false);
    });
    const Release=Event=>{
        if (!Handle.hasPointerCapture(Event.pointerId)) return;
        Handle.releasePointerCapture(Event.pointerId);
        Handle.classList.remove('dragging');
        document.body.classList.remove('pane-resizing');
        RetainPaneWidths();
        if (LiveRenderer) LiveRenderer.Refresh();
    };
    Handle.addEventListener('pointerup',Release);
    Handle.addEventListener('pointercancel',Release);
    Handle.addEventListener('dblclick',()=>{
        ConfigurePaneWidth(Side,PaneLimits[Side].Default);
        ConfigurePanelCollapse(Side,false);
        RetainPaneWidths();
    });
    Handle.addEventListener('keydown',Event=>{
        if (Event.key!=='ArrowLeft' && Event.key!=='ArrowRight') return;
        Event.preventDefault();
        const Grow=(Event.key==='ArrowRight')===(Side==='left');
        ConfigurePanelCollapse(Side,false);
        ConfigurePaneWidth(Side,PaneWidths[Side]+(Grow?16:-16));
        RetainPaneWidths();
    });
}

document.querySelectorAll('.left-pane').forEach(Pane=>ConstructPaneResizer(Pane,'left'));
document.querySelectorAll('.right-pane').forEach(Pane=>ConstructPaneResizer(Pane,'right'));
if (innerWidth>700) { ConfigurePaneWidth('left',PaneWidths.left); ConfigurePaneWidth('right',PaneWidths.right); }
// The live renderer follows the column while it eases open or closed.

function ConfigurePaperScale(Amount)
{
    // The sheet is laid out at A4 (794 px = 210 mm) and fitted to the desk width; Amount is the zoom on top of the fit.
    const Paper=Query('#PaperPage');
    const Desk=Query('.document-desk');
    if(!Paper||!Desk)return;
    const DeskStyle=getComputedStyle(Desk);
    const Room=Math.max(200,Desk.clientWidth-parseFloat(DeskStyle.paddingLeft)-parseFloat(DeskStyle.paddingRight));
    const Scale=Math.min(1,Room/794)*Amount/100;
    Paper.style.zoom=String(Scale);
    // Below roughly 640 rendered pixels the two-column form rows stop fitting, so the sheet switches to one column: labels sit above
    // their fields instead of squeezing them into a 150 px strip.
    Paper.classList.toggle('is-tight',794*Scale<640);
    Query('#ZoomReset').textContent=Math.round(Amount)+'%';
}
new ResizeObserver(()=>{
    if(Query('#Reader').hidden)return;
    ConfigurePaperScale(Zoom);
    // The overview fits itself to the sheet again after the sheet is scaled or re-flowed.
    FitOverviewPage();
}).observe(Query('.document-desk'));
// The A4 breaks depend on the laid-out height, so a width or zoom change re-paginates the form (debounced while dragging a pane edge).
let RepaginateTimer = 0;
function ScheduleRepaginate()
{
    if (!Selected || !DocumentEnabled || DocumentSheet !== 1) return;
    clearTimeout(RepaginateTimer);
    RepaginateTimer = setTimeout(() =>
    {
        const Surface = Query('#PreviewCanvas .project-form');
        if (!Surface) return;
        const Keep = FormPage;
        // Re-pagination rebuilds the deck, so bring the sheet the reader was on back into view at the new scale.
        FormSheetFocus = true;
        PaginateProjectForm(Surface);
        ShowFormSheet(Math.min(Keep, FormSheets - 1));
        ConstructSequence();
        ConstructPageChrome();
    }, 260);
}
window.addEventListener('resize', ScheduleRepaginate);
Query('#ZoomIn').addEventListener('click', ScheduleRepaginate);
Query('#ZoomOut').addEventListener('click', ScheduleRepaginate);
Query('#ZoomReset').addEventListener('click', ScheduleRepaginate);


