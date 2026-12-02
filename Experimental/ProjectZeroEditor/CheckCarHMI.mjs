import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

// The car HMI dashboard is a prototype cluster: it boots through two states, then runs a live vehicle model. This checks the
// sequence, that the instruments agree with each other, that the style wheel and drive modes work from the keyboard and the
// mouse, and that nothing on the cluster overlaps anything else.
const Folder = path.dirname(fileURLToPath(import.meta.url));
const Root = path.resolve(Folder, '../..');
const Port = Number(process.env.CAR_HMI_PORT || 8786);
const Url = `http://127.0.0.1:${Port}/CarHMI.html`;
const Server = spawn('python3', ['-m', 'http.server', String(Port), '--bind', '127.0.0.1', '--directory', path.join(Root, 'Experimental/CarHMI')], { stdio: 'ignore' });
const Stop = () => { try { Server.kill('SIGTERM'); } catch {} };
process.on('exit', Stop);
await new Promise(Resolve => setTimeout(Resolve, 700));

const Browser = await chromium.launch({ executablePath: process.env.FRONTIER_BROWSER_EXECUTABLE || '/tmp/chromium', args: ['--no-sandbox'] });
const Page = await Browser.newPage({ viewport: { width: 1200, height: 496 }, deviceScaleFactor: 1 });
const Errors = [];
Page.on('pageerror', Error => Errors.push(Error.message));
Page.on('console', Message => { if (Message.type() === 'error') Errors.push(Message.text()); });
const State = () => Page.evaluate(() => window.Telemetry.Read());
const Live = () => Page.waitForFunction(() => window.Telemetry && window.Telemetry.Read().State === 'live', { timeout: 15000 });

try
{
    await Page.goto(Url, { waitUntil: 'load' });

    // 1. Boot: the splash names the four subsystems, marks each one, then hands over to initialisation.
    await Page.waitForSelector('#boot .step');
    assert.equal(await Page.locator('#boot .step').count(), 4, 'the splash lists four boot steps');
    assert.equal(await Page.evaluate(() => document.querySelector('#stage').dataset.state), 'boot', 'the cluster starts in boot');
    await Page.waitForFunction(() => document.querySelectorAll('#boot .step.done').length >= 2, { timeout: 8000 });
    await Page.waitForFunction(() => document.querySelector('#stage').dataset.state === 'init', { timeout: 8000 });
    assert.equal(await Page.locator('#boot .step.done b').first().textContent(), 'OK', 'a completed boot step reports OK');

    // 2. Initialising: every band is animating in, and the needles sweep the full scale before settling.
    const Swept = await Page.evaluate(() => ({
        Bands: ['#top', '#center', '#bottom'].map(Selector => getComputedStyle(document.querySelector(Selector)).animationName),
        Rpm: window.Telemetry.Read().Rpm }));
    assert.deepEqual(Swept.Bands, ['bandIn', 'bandIn', 'bandIn'], 'the three bands wipe in during initialisation');
    assert(Swept.Rpm > 0, 'the needles are moving during initialisation');

    // 3. Live: settle on the reference reading, and keep the instruments consistent with the vehicle model.
    await Live();
    const Settled = await State();
    assert.equal(Settled.Gear, 5, 'the cluster settles on fifth');
    assert(Math.abs(Settled.Speed - 110) < 4, `the cluster settles near 110 mph (${Settled.Speed.toFixed(1)})`);
    assert(Math.abs(Settled.Rpm - Settled.ExpectedRpm) < 260, 'the revs agree with the gear and the road speed');
    assert.equal(Settled.GearText, '5', 'the gear numeral matches the model');
    assert.equal(Settled.RpmText, String(Math.round(Settled.Rpm)), 'the rev plate matches the model');
    assert.equal(Settled.SpeedText, String(Math.round(Settled.Speed)), 'the speed numeral matches the model');
    // At ~4.4k the first three bays are full and the fourth is part-filled: five thousand would light the fifth.
    const Filled = Settled.Fills.map(Fill => parseFloat(Fill));
    assert(Filled.slice(0, 3).every(Fill => Fill === 100), 'the ladder fills the bays the revs have passed');
    assert(Filled[3] > 5 && Filled[3] < 100, 'the ladder part-fills the bay the revs are in');
    assert.equal(Filled[5], 0, 'a bay the revs have not reached stays empty');

    // 4. The model runs, and the ladder follows it between samples.
    const Before = await State();
    await Page.waitForTimeout(900);
    const After = await State();
    assert.notEqual(Math.round(Before.Rpm), Math.round(After.Rpm), 'the revs keep moving while the cluster is live');

    // 5. Driving: W pulls, S stops, and the gear steps through the box as the speed changes.
    await Page.keyboard.down('w');
    await Page.waitForTimeout(1400);
    const Accelerating = await State();
    await Page.keyboard.up('w');
    assert(Accelerating.Speed > After.Speed + 25, `throttle raises the road speed (${Math.round(After.Speed)} → ${Math.round(Accelerating.Speed)})`);
    assert(Accelerating.Gear >= After.Gear, 'the box shifts up, never down, under throttle');
    await Page.keyboard.down('s');
    await Page.waitForTimeout(1400);
    const Braking = await State();
    await Page.keyboard.up('s');
    assert(Braking.Speed < Accelerating.Speed - 25, 'the brake pulls the speed down');
    await Page.waitForTimeout(1600);
    assert.equal(await Page.locator('#driveState').textContent(), 'COAST', 'the drive-state chip reports coasting between inputs');

    // 6. Skins: the arrows and the style wheel step through all seven, each with its own accent.
    const Themes = await Page.evaluate(() => window.Telemetry.Themes.map(Theme => Theme.Token));
    assert.equal(Themes.length, 7, 'the cluster ships seven skins');
    const Accents = new Set();
    for (let Index = 0; Index < Themes.length; Index++)
    {
        await Page.evaluate(Position => window.Telemetry.SetTheme(Position), Index);
        await Page.waitForTimeout(120);
        const Skin = await Page.evaluate(() => ({
            Stage: document.querySelector('#stage').dataset.theme,
            Hot: getComputedStyle(document.querySelector('#stage')).getPropertyValue('--hot').trim(),
            Name: document.querySelector('#carouselName').textContent.trim(),
            Current: document.querySelector('#wheel .slot.is-current')?.textContent.trim() }));
        assert.equal(Skin.Stage, Themes[Index], `skin ${Themes[Index]} is applied`);
        assert.match(Skin.Name.toLowerCase(), new RegExp(Themes[Index].replace(' ', ' ')), 'the carousel names the active skin');
        assert.equal(Skin.Current, await Page.evaluate(Position => window.Telemetry.Themes[Position].Name, Index), 'the wheel marks the active skin');
        Accents.add(Skin.Hot);
    }
    assert.equal(Accents.size, 7, 'every skin has its own accent colour');

    // Arrows step the skin and peek the wheel; the sweep and the wheel both animate.
    await Page.evaluate(() => window.Telemetry.SetTheme(0));
    await Page.keyboard.press('ArrowDown');
    await Page.waitForTimeout(120);
    assert.equal((await State()).Theme, Themes[1], 'down steps to the next skin');
    assert.equal(await Page.evaluate(() => document.querySelector('#wheel').classList.contains('show')), true, 'using the arrows peeks the style wheel');
    assert.equal(await Page.evaluate(() => getComputedStyle(document.querySelector('#sweep')).animationName), 'sweepAcross', 'a colour bar sweeps the cluster on a skin change');
    await Page.keyboard.press('ArrowUp');
    await Page.waitForTimeout(120);
    assert.equal((await State()).Theme, Themes[0], 'up steps back');
    await Page.keyboard.press('5');
    await Page.waitForTimeout(120);
    assert.equal((await State()).Theme, Themes[4], 'a digit jumps straight to a skin');

    // Clicking a slot in the wheel goes to that skin.
    await Page.keyboard.press('ArrowDown');
    await Page.waitForTimeout(200);
    const SlotText = await Page.locator('#wheel .slot').nth(4).textContent();
    await Page.locator('#wheel .slot').nth(4).click();
    await Page.waitForTimeout(200);
    const Jumped = await Page.evaluate(() => document.querySelector('#carouselName').textContent);
    assert(Jumped.includes(SlotText.trim()), 'clicking a slot in the wheel moves to that skin');

    // A horizontal mouse sweep steps skins as well.
    await Page.evaluate(() => window.Telemetry.SetTheme(0));
    await Page.mouse.move(420, 250);
    await Page.mouse.down();
    await Page.mouse.move(860, 250, { steps: 10 });
    await Page.mouse.up();
    await Page.waitForTimeout(250);
    assert.notEqual((await State()).Theme, 'ignition', 'a mouse sweep changes the skin');

    // 7. Drive modes retune the cluster: the gearbox letter, the redline bays and the resting tyre band all change.
    await Page.evaluate(() => window.Telemetry.SetTheme(0));
    const ModeNames = await Page.evaluate(() => window.Telemetry.Modes.map(Mode => Mode.Token));
    const Seen = [];
    for (let Index = 0; Index < ModeNames.length; Index++)
    {
        await Page.evaluate(Position => window.Telemetry.SetMode(Position), Index);
        await Page.waitForTimeout(160);
        Seen.push(await Page.evaluate(() => ({
            Mode: document.querySelector('#stage').dataset.mode,
            Name: document.querySelector('#modeName').textContent,
            Pill: document.querySelector('#shiftPill').textContent,
            Redline: document.querySelectorAll('#bays .bay.redline').length })));
    }
    assert.deepEqual(Seen.map(Mode => Mode.Mode), ModeNames, 'every drive mode applies');
    assert.deepEqual(Seen.map(Mode => Mode.Pill), ['A', 'S', 'E', 'T'], 'each mode stamps the shift gate');
    assert.deepEqual(Seen.map(Mode => Mode.Name), ['COMFORT', 'SPORT', 'ECO', 'TRACK'], 'the mode chip names the mode');
    assert.equal(new Set(Seen.map(Mode => Mode.Redline)).size > 1, true, 'the redline bays move with the mode');
    await Page.keyboard.press('m');
    await Page.waitForTimeout(160);
    assert.equal((await State()).Mode, ModeNames[0], 'M cycles back round to comfort');

    // 8. Boot can be replayed, and the cluster returns to live afterwards.
    await Page.keyboard.press('r');
    await Page.waitForTimeout(200);
    assert.equal((await State()).State, 'boot', 'R restarts the boot sequence');
    await Live();

    // 9. Layout: the cluster is a fixed 1200 × 496 instrument; no two readings may sit on top of each other.
    const Boxes = await Page.evaluate(() =>
    {
        const Box = Selector => { const Node = document.querySelector(Selector); const Rect = Node.getBoundingClientRect(); return { Selector, Left: Rect.left, Top: Rect.top, Right: Rect.right, Bottom: Rect.bottom }; };
        return ['#shift', '#gear', '#speed', '#side', '#tacho', '#top .gauges', '#bottom', '#ladder'].map(Box);
    });
    const Overlap = (A, B) => A.Left < B.Right - 1 && B.Left < A.Right - 1 && A.Top < B.Bottom - 1 && B.Top < A.Bottom - 1;
    const Pairs = [];
    for (let Outer = 0; Outer < Boxes.length; Outer++)
        for (let Inner = Outer + 1; Inner < Boxes.length; Inner++)
            if (Overlap(Boxes[Outer], Boxes[Inner])) Pairs.push(`${Boxes[Outer].Selector} × ${Boxes[Inner].Selector}`);
    assert.deepEqual(Pairs, [], `no instrument overlaps another (${Pairs.join(', ')})`);
    const GearBox = Boxes.find(Box => Box.Selector === '#gear');
    const SpeedBox = Boxes.find(Box => Box.Selector === '#speed');
    assert(GearBox.Bottom <= 496 && SpeedBox.Right <= 1200, 'the readings stay inside the cluster');
    assert.equal(await Page.evaluate(() => document.documentElement.scrollWidth <= 1200), true, 'the cluster does not overflow the display');

    // 10. The hint strip names the keys that actually work.
    const Hint = await Page.locator('#hint').innerText();
    for (const Key of ['STYLE', 'MODE', 'DRIVE', 'BOOST']) assert(Hint.toUpperCase().includes(Key), `the hint strip names ${Key}`);

    assert.deepEqual(Errors, [], 'the dashboard reports no script errors');
    console.log('PASS: boot → initialising → live cluster, revs that agree with gear and speed, seven skins from keys/mouse/click, four drive modes, and no overlapping instruments.');
}
catch (Failure)
{
    console.error(Failure);
    process.exitCode = 1;
}
finally
{
    await Browser.close();
    Stop();
}
