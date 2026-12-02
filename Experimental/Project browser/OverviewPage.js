//==========================================================================================================================================
//                                                            OVERVIEWPAGE.JS
//==========================================================================================================================================
// 🧩 Page 1 of Overview.md: the project as the cover of a printed report — a cover plate with the project's own render, the name and a
// one-line description, then a single facts ribbon and two quiet lists: what the project is made of (its pages) and where it came from
// (its versions). Everything the page needs beyond that — the file set, render settings, services and terms — belongs to the Project
// settings page, so the cover stays readable instead of restating it. Every row links: a contents row, a level thumbnail or a version
// turns to its page.

// The document's own pages, in reader order: the levels, this cover, then Project settings when the file has it.
function ProjectContents()
{
    const Levels = Selected.Views.length;
    // One level reads "Level 01", one assembly "Assembly 01": the caption is singular because it names a single page.
    const [Kind] = QueryViewKinds();
    return [
        ...Selected.Views.map((Name, Index) => [Name, `${Kind} ${String(Index + 1).padStart(2, '0')}`, Index + 1]),
        ['Overview', 'This page', Levels + 1],
        ...(QueryProjectDetailsEnabled() ? [['Project settings', 'Identity, render, services, terms', Levels + 2]] : [])
    ];
}
function ConstructOverviewPage(Surface)
{
    const Details = QueryProjectDetailsEnabled() ? RetrieveProjectDetails(Selected) : null;
    const Version = Selected.Revisions.length - ActiveRevision;
    const Levels = Selected.Views.length;
    const Contents = ProjectContents();
    const Application = Applications[QueryApplication(Selected)].Title;
    const Mark = Details?.Project.Icon ? `<img src="${Escape(Details.Project.Icon)}" alt="">` : `<span>${Escape((Details?.Project.Name || Selected.Title).trim().charAt(0).toUpperCase() || 'P')}</span>`;
    const Shot = Index => SnapshotCache.get(SnapshotKey(Selected, Index, ActiveRevision));
    const Picture = (Index, Extra = '') => Shot(Index)
        ? `<img class="ov-shot${Extra}" src="${Escape(Shot(Index))}" alt="${Escape(Selected.Views[Index] || '')}">`
        : `<span class="ov-pending${Extra}">${Icon('image')}</span>`;
    // Three facts, not seven: what the file is, how big it is, and where it opens. The rest live on the Project settings page.
    const Facts = [
        Details ? `${Details.Render.Width} × ${Details.Render.Height}` : Selected.Extension,
        `${Levels} ${Levels === 1 ? 'level' : 'levels'}`,
        `Version ${Details?.Project.Version || Version}`,
        `Opens in ${Application}`
    ];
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
                    <h1>${Escape(Details?.Project.Name || Selected.Title)}</h1>
                    <p class="ov-lede">${Escape(Details?.Project.Description || Selected.Description)}</p>
                </div>
            </div>
            <p class="ov-facts">${Facts.map(Fact => `<span>${Escape(Fact)}</span>`).join('')}</p>
        </header>

        <section class="ov-block">
            <h2 class="ov-heading">In this project</h2>
            <ol class="ov-contents">${Contents.map(([Name, Caption, Page], Index) => `<li><button type="button" data-goto-page="${Page}">${Index < Levels ? `<span class="ov-thumb">${Picture(Index)}</span>` : `<span class="ov-thumb ov-thumb-page">${Icon('file')}</span>`}<span class="ov-entry"><b>${Escape(Name)}</b><small>${Escape(Caption)}</small></span><i></i><span class="ov-page">${Page}</span></button></li>`).join('')}</ol>
        </section>

        ${Selected.Revisions.length > 1 ? `<section class="ov-block">
            <h2 class="ov-heading">Versions</h2>
            <ol class="ov-history">${Selected.Revisions.map((Label, Index) => `<li class="${Index === ActiveRevision ? 'current' : ''}"><span class="ov-dot"></span><span class="ov-entry"><b>Version ${Selected.Revisions.length - Index}</b><small>${Escape(Stamp(Index))}</small></span><span class="ov-note">${Escape(Label)}</span></li>`).join('')}</ol>
        </section>` : ''}
    </article>`;
    Surface.querySelectorAll('[data-goto-page]').forEach(Target => Target.addEventListener('click', () => ConfigurePage(Number(Target.dataset.gotoPage) - 1)));
    FitOverviewPage();
}
// The cover is one A4 sheet: a project with many levels or revisions needs more room than the sheet has, so the page steps down through
// two densities until its text fits under the plate instead of running past the footer.
function FitOverviewPage()
{
    const Doc = Query('#PreviewCanvas .overview-doc');
    const Paper = FormPageRoot();
    if (!Doc || !Paper) return;
    const Canvas = Doc.parentElement;
    // Measured in A4 pixels so the fitted zoom does not change the answer. The plate is a flex child and absorbs the room the words leave,
    // so the page can never push past the sheet on its own: what has to fit is the text at the plate's smallest size.
    const Zoom = () => Number(Paper.style.zoom) || 1;
    const Overflowing = () =>
    {
        // Natural height: the page normally stretches to fill the sheet, so it has to stop growing for a moment to be measured, then
        // stretch again before the next density is read.
        const Stretch = Doc.style.cssText;
        Doc.style.flex = 'none';
        Doc.style.height = 'auto';
        const Needed = Doc.getBoundingClientRect().height / Zoom();
        Doc.style.cssText = Stretch;
        return Needed > Canvas.clientHeight / Zoom();
    };
    Doc.classList.remove('is-compact', 'is-dense');
    if (!Overflowing()) return;
    Doc.classList.add('is-compact');
    if (!Overflowing()) return;
    Doc.classList.add('is-dense');
}
