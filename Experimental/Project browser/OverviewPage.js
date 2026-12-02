//==========================================================================================================================================
//                                                            OVERVIEWPAGE.JS
//==========================================================================================================================================
// 🧩 Page 1 of Overview.md: the project as the cover of a printed report. A full-width cover plate carries the project's own render, its
// mark, name and description; the facts run under it as a strip; the contents list every page with a thumbnail and a page number; the
// build panel reads what page 2 would build (engine, frame rate, services, terms); the history closes the page. Every entry links: a
// contents row, a level thumbnail, a level in the strip or "Edit on page …" turns to that page.

// What the project's folder holds, as the browser can describe it: the level files, the manifest page 2 edits, and the sample assets.
function ProjectFiles()
{
    const Details = QueryProjectDetailsEnabled() ? RetrieveProjectDetails(Selected) : null;
    const Folder = (Selected.Path || '').split('/').slice(0, -1).join('/') || 'Projects';
    const Slug = Selected.Title.replace(/\s+/g, '');
    // A summary, not a directory listing: the folder, the first level files, the manifest the details page edits and the asset folder.
    // Longer projects fold the extra levels into one line so the page stays on its sheet.
    const Levels = Selected.Views.map((Name, Index) => ['level', `${Slug}_${String(Index + 1).padStart(2, '0')}${Selected.Extension}`, Name]);
    const Shown = Levels.slice(0, 3);
    const Rest = Levels.length - Shown.length;
    return [
        ['folder', Folder + '/', 'Project folder'],
        ...Shown,
        ...(Rest > 0 ? [['more', `${Rest} more level file${Rest > 1 ? 's' : ''}`, '']] : []),
        ...(Details ? [['project', 'Content/Project.json', 'Identity, render, services, terms']] : []),
        ['folder', 'Assets/', `${Selected.Views.length + 3} files`]
    ];
}
function ConstructOverviewPage(Surface)
{
    const Details = QueryProjectDetailsEnabled() ? RetrieveProjectDetails(Selected) : null;
    const Version = Selected.Revisions.length - ActiveRevision;
    const Levels = Selected.Views.length;
    const RailName = Query('#RailTitle').textContent;
    const DetailsPage = Levels + 2;
    const Application = Applications[QueryApplication(Selected)].Title;
    const Mark = Details?.Project.Icon ? `<img src="${Escape(Details.Project.Icon)}" alt="">` : `<span>${Escape((Details?.Project.Name || Selected.Title).trim().charAt(0).toUpperCase() || 'P')}</span>`;
    const Shot = Index => SnapshotCache.get(SnapshotKey(Selected, Index, ActiveRevision));
    const Picture = (Index, Extra = '') => Shot(Index)
        ? `<img class="ov-shot${Extra}" src="${Escape(Shot(Index))}" alt="${Escape(Selected.Views[Index] || '')}">`
        : `<span class="ov-pending${Extra}">${Icon('image')}</span>`;
    const Engine = (RenderEngines.find(([Token]) => Token === Details?.Render.Engine) || RenderEngines[0])[1];
    const FrameRate = Details ? (Details.Render.FrameRate === 'Unlimited' ? 'Uncapped' : `${Details.Render.FrameRate} fps`) : '—';
    // The strip reads left to right as what the file is: format, output, renderer, editor and when it was last opened. The cover above
    // already carries the level and revision counts, so the strip does not repeat them.
    const Glance = [
        ['Format', Selected.Extension, FormatTitles[Selected.Category] || 'File'],
        ['Output', Details ? `${Details.Render.Width} × ${Details.Render.Height}` : '—', Details ? `${FrameRate}${Details.Render.VSync ? ' · V-Sync' : ''}` : ''],
        ['Renderer', Details ? Engine.replace(/ · .*$/, '') : '—', 'World render engine'],
        ['Opens in', Application, QueryApplication(Selected) === 'solidarc' ? 'CAD workspace' : 'Project workspace'],
        ['Last opened', Selected.Opened || '—', 'Local sample']
    ];
    const Contents = [
        ...Selected.Views.map((Name, Index) => [Name, `${RailName.replace(/s$/, '')} ${String(Index + 1).padStart(2, '0')}`, Index + 1]),
        ['Overview', 'This page', Levels + 1],
        ...(Details ? [['Project settings', 'Identity, render engine, frame rate, services, terms', DetailsPage]] : [])
    ];
    const Services = Details && QueryOnlineServicesEnabled() ? [['Epic Online Services', Details.Online.Eos.Enabled], ['Photon multiplayer', Details.Online.Photon.Enabled]] : [];
    let Section = 0;
    const Heading = Title => `<h2 class="ov-heading"><span>${String(++Section).padStart(2, '0')}</span>${Escape(Title)}<i></i></h2>`;
    const Stamp = Index => Index === 0 ? 'Today' : Index === 1 ? '15 Oct 2026' : Index === 2 ? '12 Oct 2026' : '09 Oct 2026';
    Surface.innerHTML = `<article class="overview-doc">
        <header class="ov-cover">
            <figure class="ov-plate" data-goto-page="1">${Picture(0, ' is-plate')}
                <span class="ov-plate-wash"></span>
                <span class="ov-plate-tag">${Icon('cube')}Reference render · WebGL 2</span>
            </figure>
            <div class="ov-cover-row">
                <div class="ov-mark">${Mark}</div>
                <div class="ov-cover-text">
                    <span class="ov-eyebrow">Project overview · ${Escape(Selected.Extension)}</span>
                    <h1>${Escape(Details?.Project.Name || Selected.Title)}</h1>
                </div>
                <dl class="ov-cover-facts">
                    <div><dt>Levels</dt><dd>${Levels}</dd></div>
                    <div><dt>Version</dt><dd>${Escape(Details?.Project.Version || String(Version))}</dd></div>
                    <div><dt>Revisions</dt><dd>${Selected.Revisions.length}</dd></div>
                </dl>
            </div>
            <p class="ov-lede">${Escape(Details?.Project.Description || Selected.Description)}</p>
            ${Details?.Project.Publisher ? `<p class="ov-byline">${Escape(Details.Project.Publisher)}</p>` : ''}
        </header>

        <dl class="ov-glance">${Glance.map(([Term, Detail, Hint]) => `<div><dt>${Escape(Term)}</dt><dd>${Escape(Detail)}</dd><small>${Escape(Hint)}</small></div>`).join('')}</dl>

        <div class="ov-columns">
            <section>
                ${Heading('Contents')}
                <ol class="ov-contents">${Contents.map(([Name, Caption, Page], Index) => `<li><button type="button" data-goto-page="${Page}">${Index < Levels ? `<span class="ov-thumb">${Picture(Index)}</span>` : `<span class="ov-thumb ov-thumb-page">${Icon('file')}</span>`}<span class="ov-entry"><b>${Escape(Name)}</b><small>${Escape(Caption)}</small></span><i></i><span class="ov-page">${Page}</span></button></li>`).join('')}</ol>
                <section class="ov-files-block">
                ${Heading('Files')}
                <ul class="ov-files">${ProjectFiles().map(([Kind, Name, Detail]) =>
                    `<li><span class="ov-file-kind ${Kind}">${Icon(Kind === 'folder' ? 'folder' : Kind === 'project' ? 'cube' : 'file')}</span><span class="ov-file-name">${Escape(Name)}</span><span class="ov-file-detail">${Escape(Detail)}</span></li>`).join('')}</ul>
                </section>
            </section>
            <section>
                ${Details ? `${Heading('Build')}
                <dl class="ov-build">
                    <dt>Package</dt><dd class="mono">${Escape(Details.Project.PackageName || '—')}</dd>
                    <dt>Renderer</dt><dd>${Escape(Engine)}</dd>
                    <dt>Frame rate</dt><dd>${Escape(FrameRate)}${Details.Render.VSync ? ' · V-Sync' : ''}${Details.Render.DynamicResolution ? ' · dynamic resolution' : ''}</dd>
                    <dt>Start</dt><dd>${Escape(Selected.Views[+Details.Render.DefaultLevel] || Selected.Views[0] || '—')}</dd>
                    ${Services.map(([Name, On]) => `<dt>${Escape(Name)}</dt><dd><span class="ov-state${On ? ' on' : ''}">${On ? 'On' : 'Off'}</span></dd>`).join('')}
                    <dt>Terms</dt><dd>${Details.Legal.Terms.trim() ? `${Details.Legal.Terms.trim().split(/\s+/).length} words${Details.Legal.RequireAcceptance ? ' · accepted at launch' : ''}` : 'Not written yet'}</dd>
                </dl>
                <button type="button" class="ov-link" data-goto-page="${DetailsPage}">Edit on page ${DetailsPage}<svg class="icon" aria-hidden="true"><use href="#arrow"/></svg></button>` : ''}
            </section>
        </div>

        ${Heading('History')}
        <ol class="ov-history">${Selected.Revisions.map((Label, Index) => `<li class="${Index === ActiveRevision ? 'current' : ''}"><span class="ov-dot"></span><b>Version ${Selected.Revisions.length - Index}</b><small>${Escape(Stamp(Index))}</small><span>${Escape(Label)}</span></li>`).join('')}</ol>
        <p class="ov-colophon">${Icon('file')}Overview.md · page ${Levels + 1} of ${Details ? DetailsPage : Levels + 1}${Details ? ` · project details continue on page ${DetailsPage}` : ''}</p>
    </article>`;
    Surface.querySelectorAll('[data-goto-page]').forEach(Target => Target.addEventListener('click', () => ConfigurePage(Number(Target.dataset.gotoPage) - 1)));
    FitOverviewPage();
}
// The cover page is one A4 sheet: a project with more levels, files and revisions takes more room, so the page steps down through two
// densities until it prints inside the sheet instead of running past the footer.
function FitOverviewPage()
{
    const Doc = Query('#PreviewCanvas .overview-doc');
    const Paper = FormPageRoot();
    if (!Doc || !Paper) return;
    // Measured in A4 pixels so the fitted zoom does not change the answer.
    const Overflowing = () => Paper.getBoundingClientRect().height / (Number(Paper.style.zoom) || 1) > 1122;
    Doc.classList.remove('is-compact', 'is-dense');
    if (!Overflowing()) return;
    Doc.classList.add('is-compact');
    if (!Overflowing()) return;
    Doc.classList.add('is-dense');
}
