'use strict';
const scoreTicks = 96;
function scorePitch(midi) {
  const pitches = ['=C','^C','=D','^D','=E','=F','^F','=G','^G','=A','^A','=B'];
  const octave = Math.floor(midi / 12) - 5;
  return pitches[midi % 12] + (octave < 0 ? ','.repeat(-octave) : "'".repeat(octave));
}
// The ABC generated above spells every black key as a sharp.
function staffPitchName(midi) {
  const names = ['Do','Do♯','Re','Re♯','Mi','Fa','Fa♯','Sol','Sol♯','La','La♯','Si'];
  return names[midi % 12] + (Math.floor(midi / 12) - 1);
}
function staffBar(bar, hand, segments) {
  const start = Math.round(bar.start * scoreTicks);
  const end = Math.round((bar.start + bar.d) * scoreTicks);
  const tones = events.filter(e => e.hand === hand && e.b < bar.start + bar.d && e.b + e.d > bar.start)
    .map(e => ({n:e.n, from:Math.round(e.b * scoreTicks), to:Math.round((e.b + e.d) * scoreTicks)}));
  const points = new Set([start,end]);
  for (const tone of tones) {
    points.add(Math.max(start,tone.from));
    points.add(Math.min(end,tone.to));
  }
  const cuts = [...points].sort((a,b)=>a-b);
  let abc = '', triplets = 0;
  for (let i=0; i<cuts.length-1; i++) {
    const at=cuts[i], next=cuts[i+1], length=next-at;
    if (!triplets && length===32 && cuts[i+2]===at+64 && cuts[i+3]===at+96) {
      abc += '(3'; triplets=3;
    }
    const sounding=tones.filter(t=>t.from<=at && t.to>at);
    if (sounding.length) {
      const pitches = [...new Set(sounding.map(tone => tone.n))].sort((a,b) => a-b);
      segments.push({start:at/scoreTicks, end:next/scoreTicks, hand, label:pitches.map(staffPitchName).join(' · ')});
    }
    const duration=(triplets ? length*1.5 : length) + '/48';
    if (!sounding.length) abc+='z'+duration;
    else if(sounding.length===1) abc+=scorePitch(sounding[0].n)+duration+(sounding[0].to>next?'-':'');
    else abc+='['+sounding.map(t=>scorePitch(t.n)+(t.to>next?'-':'')).join('')+']'+duration;
    if(triplets) triplets--;
    abc+=' ';
  }
  return abc+'|';
}
let scoreViewKey='';
let scoreNotes = [];
// Store system centres in content coordinates; scrolling does not change them.
let scoreSystems = [];
let scoreLayoutDirty = true;
let centeredSystem = null;
let lastScrollTarget = null;
function setScoreSystems(systems) {
  scoreSystems = systems.filter(system => system.group);
  scoreLayoutDirty = true;
  lastScrollTarget = null;
  if (!scoreSystems.length) centeredSystem = null;
}
new ResizeObserver(() => { scoreLayoutDirty = true; })
  .observe(document.getElementById('scoreScroll'));

function centerScoreSystem(beat) {
  if (!scoreSystems.length) return;
  const viewport = document.getElementById('scoreScroll');
  const resized = scoreLayoutDirty;
  if (resized) {
    const staff = document.getElementById('staffView').getBoundingClientRect();
    const halfHeight = viewport.clientHeight / 2;
    for (const system of scoreSystems) {
      // Use the staff lines, whose geometry stays fixed as pitch labels appear.
      const staves = system.group.querySelectorAll('.abcjs-staff');
      const upper = (staves[0] || system.group).getBoundingClientRect();
      const lower = (staves[staves.length - 1] || system.group).getBoundingClientRect();
      system.center = (Math.min(upper.top, lower.top) + Math.max(upper.bottom, lower.bottom)) / 2 - staff.top;
    }
    const leading = Math.max(0, halfHeight - scoreSystems[0].center);
    const last = scoreSystems[scoreSystems.length - 1];
    const trailing = Math.max(0, halfHeight - (staff.height - last.center));
    viewport.style.setProperty('--score-leading', leading + 'px');
    viewport.style.setProperty('--score-trailing', trailing + 'px');
    for (const system of scoreSystems) system.scrollTop = leading + system.center - halfHeight;
    scoreLayoutDirty = false;
  }
  // Find the line under the playhead, including rests and backwards seeks.
  let index = 0, end = scoreSystems.length;
  while (index + 1 < end) {
    const mid = Math.floor((index + end) / 2);
    if (scoreSystems[mid].start <= beat) index = mid;
    else end = mid;
  }
  const system = scoreSystems[index], next = scoreSystems[index + 1];
  let target = system.scrollTop;
  if (playing && next && !reducedMotion.matches) {
    const transition = Math.min(bpm / 60 * .25, (next.start - system.start) / 2);
    const remaining = next.start - beat;
    if (transition > 0 && remaining < transition &&
        (!$('repeatPhrase').checked || next.start < phraseAt(beat).end)) {
      const progress = 1 - remaining / transition;
      const ease = progress * progress * (3 - 2 * progress);
      target += (next.scrollTop - target) * ease;
    }
  }
  const rounded = Math.round(target);
  if (rounded !== lastScrollTarget || resized) {
    // Playback supplies a new position each frame. Only paused navigation
    // needs the browser's own scrolling animation.
    const smooth = !playing && centeredSystem && !resized && !reducedMotion.matches;
    viewport.scrollTo({top:rounded, behavior:smooth ? 'smooth' : 'instant'});
    lastScrollTarget = rounded;
  }
  centeredSystem = system;
}
function highlightScore(beat) {
  centerScoreSystem(beat);
  const labels = {right:'—', left:'—'};
  for (const note of scoreNotes) {
    const active = playing && beat >= note.start && beat < note.end;
    const showLabel = staffNames.value === 'both' || staffNames.value === note.hand;
    if (active && showLabel) labels[note.hand] = note.label;
    if (active === note.active) continue;
    note.active = active;
    note.group.classList.toggle('sounding-' + note.hand, active);
    if (!active) {
      note.annotation?.remove();
      note.annotation = null;
    } else if (showLabel) {
      const box = note.group.getBBox();
      const label = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      label.setAttribute('class', 'score-pitch-label');
      label.setAttribute('x', box.x + box.width / 2);
      label.setAttribute('y', note.hand === 'right' ? box.y - 4 : box.y + box.height + 12);
      label.setAttribute('text-anchor', 'middle');
      label.textContent = note.label;
      note.group.appendChild(label);
      note.annotation = label;
    }
  }
  for (const [hand,id] of [['right','pitchRight'],['left','pitchLeft']]) {
    const output = $(id);
    if (output.textContent !== labels[hand]) output.textContent = labels[hand];
  }
}
// Measure each phrase offscreen at the width it will occupy in the continuous score.
function engravePhrase(bars, width) {
  const hands = ['right','left'].filter(handEnabled);
  const segments = {left:[], right:[]};
  const abc = ['X:1', 'M:' + (songMeta.meter || '4/4'), 'L:1/8',
    hands.length === 2 ? '%%score {right left}' : '', 'K:C',
    ...hands.flatMap(hand => ['V:' + hand + ' clef=' + (hand === 'left' ? 'bass' : 'treble'),
      bars.map(bar => staffBar(bar, hand, segments[hand])).join(' ')])].join('\n');
  const surface = document.createElement('div');
  const staging = document.createElement('div');
  staging.style.cssText = 'position:fixed;left:-100000px;top:0;visibility:hidden;pointer-events:none;width:' + (width + 30) + 'px';
  staging.append(surface);
  document.body.append(staging);
  let tune;
  try {
    [tune] = ABCJS.renderAbc(surface, abc, {add_classes:true, responsive:'resize',
      staffwidth:width, wrap:{minSpacing:1.6}, paddingtop:8, paddingbottom:8});
  } finally {
    staging.remove();
    surface.remove();
  }
  const notes = [];
  hands.forEach((hand, voice) => {
    const groups = surface.querySelectorAll('.abcjs-note.abcjs-v' + voice);
    segments[hand].forEach((segment, i) => {
      const group = groups[i];
      if (group) {
        const system = [...group.classList].find(name => /^abcjs-l\d+$/.test(name));
        notes.push({...segment, group, system, active:false});
      }
    });
  });
  let barIndex = 0;
  const systems = tune.lines.filter(line => line.staff).map((line, index) => {
    const start = bars[Math.min(barIndex, bars.length - 1)].start;
    barIndex += line.staff[0].voices[0].filter(el => el.el_type === 'bar').length;
    return {id:'abcjs-l' + index, start};
  });
  return {surface, notes, systems};
}

function phraseLayout(row, width) {
  const page = engravePhrase(chords.filter(bar => bar.row === row), width);
  page.surface.classList.add('score-page');
  page.surface.dataset.row = row;
  for (const system of page.systems)
    system.group = page.surface.querySelector('.abcjs-staff-wrapper.' + system.id);
  return page;
}

// A layout is valid for exactly one piece, note configuration and staff width.
let scoreLayout = null;
let preparingScore = null;
let backgroundLayout = null;

function currentLayout() {
  const width = Math.max(240, $('staffView').clientWidth - 30);
  if (!scoreLayout || scoreLayout.events !== events || scoreLayout.width !== width) {
    const rows = [...new Set(chords.map(chord => chord.row))];
    scoreLayout = {width, events, rows, index:new Map(rows.map((row, i) => [row, i])),
      pages:new Map(), preparedTail:rows.length, first:-1, last:-1};
    $('staffView').replaceChildren();
    scoreNotes = [];
    setScoreSystems([]);
    scoreViewKey = '';
  }
  return scoreLayout;
}

function rowsToPlay(layout, index) {
  const at = layout.index.get(chords[index].row);
  const first = Math.max(0, at - 1);
  const end = $('repeatPhrase').checked ? at + 2 : layout.rows.length;
  return layout.rows.slice(first, end);
}

function mountScorePages(layout, row) {
  const host = $('staffView');
  const at = layout.index.get(row);
  if (at === undefined || !layout.pages.has(row)) return;
  let first = at, last = at;
  while (first > 0 && layout.pages.has(layout.rows[first - 1])) first--;
  while (last + 1 < layout.rows.length && layout.pages.has(layout.rows[last + 1])) last++;
  if (first === layout.first && last === layout.last) return;

  // A seek to an isolated page can precede layout of the intervening phrases.
  // During ordinary playback we only extend the same continuous strip of paper.
  if (layout.first < first || layout.last > last) {
    host.replaceChildren();
    layout.first = at;
    layout.last = at - 1;
  }
  for (let i = layout.first - 1; i >= first; i--) host.prepend(layout.pages.get(layout.rows[i]).surface);
  for (let i = layout.last + 1; i <= last; i++) host.append(layout.pages.get(layout.rows[i]).surface);
  layout.first = first;
  layout.last = last;
  const systems = layout.rows.slice(first, last + 1).flatMap(r => layout.pages.get(r).systems);
  setScoreSystems(systems);
  centerScoreSystem(Math.min(total, current()));
}

function preparePage(layout, row, activeRow) {
  if (!layout.pages.has(row)) {
    layout.pages.set(row, phraseLayout(row, layout.width));
    while (layout.preparedTail > 0 && layout.pages.has(layout.rows[layout.preparedTail - 1]))
      layout.preparedTail--;
    mountScorePages(layout, activeRow);
  } else {
    const at = layout.index.get(activeRow);
    if (at < layout.first || at > layout.last) mountScorePages(layout, activeRow);
  }
  return layout.pages.get(row);
}

function scorePlaybackReady(index) {
  if ($('scorePanel').hidden || !chords[index]) return false;
  const layout = currentLayout();
  const first = Math.max(0, layout.index.get(chords[index].row) - 1);
  if (layout.preparedTail <= first) return true;
  return $('repeatPhrase').checked && rowsToPlay(layout, index).every(row => layout.pages.has(row));
}

function yieldForScore() {
  return new Promise(resolve => {
    if (window.requestIdleCallback) requestIdleCallback(resolve, {timeout:150});
    else setTimeout(resolve, 16);
  });
}

async function prepareScorePlayback(index, stillWanted, onProgress) {
  if (!chords[index] || $('scorePanel').hidden) return false;
  const layout = currentLayout();
  const activeRow = chords[index].row;
  const rows = rowsToPlay(layout, index);
  const job = {};
  preparingScore = job;
  const valid = () => preparingScore === job && stillWanted() &&
    !$('scorePanel').hidden && currentLayout() === layout;
  try {
    let done = rows.filter(row => layout.pages.has(row)).length;
    onProgress?.(done, rows.length);
    for (const row of rows) {
      if (layout.pages.has(row)) continue;
      await yieldForScore();
      if (!valid()) return false;
      preparePage(layout, row, activeRow);
      onProgress?.(++done, rows.length);
    }
    return valid();
  } finally {
    if (preparingScore === job) preparingScore = null;
  }
}

function queuePausedLayout(layout, index) {
  if (backgroundLayout || preparingScore || playing || scorePlaybackReady(index)) return;
  const next = rowsToPlay(layout, index).find(row => !layout.pages.has(row));
  if (next === undefined) return;
  backgroundLayout = layout;
  yieldForScore().then(() => {
    backgroundLayout = null;
    if (playing || preparingScore || $('scorePanel').hidden ||
      currentLayout() !== layout || !chords.length || chords[indexAt(current())].row !== chords[index].row) return;
    preparePage(layout, next, chords[index].row);
    queuePausedLayout(layout, index);
  });
}

function displayScore(index, beat=current()) {
  if ($('scorePanel').hidden || !chords.length) return;
  const layout = currentLayout();
  const row = chords[index].row;
  const key = row + '/' + layout.width;
  if (scoreViewKey !== key) {
    if (!layout.pages.has(row) && playing) schedule();
    const page = preparePage(layout, row, row);
    for (const note of scoreNotes) {
      if (!note.active) continue;
      note.active = false;
      note.group.classList.remove('sounding-' + note.hand);
      note.annotation?.remove();
      note.annotation = null;
    }
    scoreViewKey = key;
    $('scoreCaption').textContent = phrases[row].label;
    scoreNotes = page.notes;
  }
  highlightScore(beat);
  if (!playing) queuePausedLayout(layout, index);
}
