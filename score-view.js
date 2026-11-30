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
function staffBar(bar, hand, segments, notes) {
  const start = Math.round(bar.start * scoreTicks);
  const end = Math.round((bar.start + bar.d) * scoreTicks);
  const tones = notes.filter(e => e.hand === hand && e.b < bar.start + bar.d && e.b + e.d > bar.start)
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
let activeMeasure = null;
let pickedMeasure = null;

const staffView = document.getElementById('staffView');
function selectStaffMeasure(event) {
  const target = event.target.closest('.score-measure');
  if (!target) return;
  if (event.type === 'keydown' && event.key !== 'Enter' && event.key !== ' ') return;
  if (event.type === 'click' && event.button !== 0) return;
  event.preventDefault();
  pickedMeasure?.classList.remove('is-picked');
  pickedMeasure = target;
  target.classList.add('is-picked');
  go(Number(target.dataset.beat));
}
staffView.addEventListener('click', selectStaffMeasure);
staffView.addEventListener('keydown', selectStaffMeasure);

function markStaffMeasure(measure) {
  if (pickedMeasure && pickedMeasure !== measure) {
    pickedMeasure.classList.remove('is-picked');
    pickedMeasure = null;
  }
  if (measure === activeMeasure) return;
  activeMeasure?.removeAttribute('aria-current');
  measure?.setAttribute('aria-current', 'true');
  activeMeasure = measure;
}

function addMeasureTargets(surface, bars) {
  const targets = new Map();
  for (const system of surface.querySelectorAll('.abcjs-staff-wrapper')) {
    const staff = system.querySelector('.abcjs-staff.abcjs-v0');
    if (!staff) continue;
    const bounds = system.getBBox();
    let left = staff.getBBox().x;
    // ABCJS draws the closing barline once per voice. The mm class indexes
    // the measure within the whole rendered phrase, even across staff systems.
    for (const barline of system.querySelectorAll('.abcjs-bar.abcjs-v0')) {
      const measureClass = [...barline.classList].find(name => /^abcjs-mm\d+$/.test(name));
      const bar = bars[Number(measureClass?.slice('abcjs-mm'.length))];
      const {x, width} = barline.getBBox();
      const right = x + width / 2;
      if (!bar || right <= left) continue;
      const target = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      target.setAttribute('class', 'score-measure');
      target.setAttribute('x', left);
      target.setAttribute('y', bounds.y - 3);
      target.setAttribute('width', right - left);
      target.setAttribute('height', bounds.height + 6);
      target.setAttribute('tabindex', '0');
      target.setAttribute('role', 'button');
      target.setAttribute('aria-label', songMeta.score ? bar.c : 'Acorde ' + chordLabel(bar.c));
      target.dataset.beat = bar.start;
      system.append(target);
      targets.set(bar, target);
      left = right;
    }
  }
  return targets;
}
// Store system positions in paper coordinates, independent of scroll.
let scoreSystems = [];
let scoreLayoutDirty = true;
let followingSystem = null;
let lastScrollTarget = null;
function setScoreSystems(systems) {
  scoreSystems = systems.filter(system => system.group);
  scoreLayoutDirty = true;
  lastScrollTarget = null;
  if (!scoreSystems.length) followingSystem = null;
}
new ResizeObserver(() => { scoreLayoutDirty = true; })
  .observe(document.getElementById('scoreScroll'));

function followScoreSystem(beat) {
  if (!scoreSystems.length) return;
  const viewport = document.getElementById('scoreScroll');
  const resized = scoreLayoutDirty;
  if (resized) {
    const staff = document.getElementById('staffView').getBoundingClientRect();
    for (const system of scoreSystems) {
      // Measure the fixed hit area so sounding pitch labels cannot move the paper.
      const bounds = (system.group.querySelector('.score-measure') || system.group).getBoundingClientRect();
      // Leave room for the treble annotation above the first visible notes.
      const labelClearance = 16;
      system.scrollTop = Math.max(0, bounds.top - staff.top - labelClearance);
    }
    const last = scoreSystems.at(-1);
    const trailing = Math.max(0, viewport.clientHeight + last.scrollTop - staff.height);
    viewport.style.setProperty('--score-trailing', Math.ceil(trailing) + 'px');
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
  if (rounded !== lastScrollTarget || resized || (playing && Math.abs(viewport.scrollTop - rounded) > 1)) {
    // Playback supplies a new position each frame. Only paused navigation
    // needs the browser's own scrolling animation.
    const smooth = !playing && followingSystem && !resized && !reducedMotion.matches;
    viewport.scrollTo({top:rounded, behavior:smooth ? 'smooth' : 'instant'});
    lastScrollTarget = rounded;
  }
  followingSystem = system;
}
function highlightScore(beat) {
  followScoreSystem(beat);
  const labels = {right:'—', left:'—'};
  const sounding = playing && playbackMoment().remaining === 0;
  for (const note of scoreNotes) {
    const active = sounding && handEnabled(note.hand) && beat >= note.start && beat < note.end;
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
      const viewBox = label.ownerSVGElement.viewBox.baseVal;
      if (viewBox.width > 0) {
        const margin = 3;
        const left = viewBox.x + margin;
        const right = viewBox.x + viewBox.width - margin;
        const bounds = label.getBBox();
        const maxWidth = right - left;
        if (bounds.width > maxWidth) {
          label.setAttribute('textLength', maxWidth);
          label.setAttribute('lengthAdjust', 'spacingAndGlyphs');
          label.setAttribute('x', (left + right) / 2);
        } else {
          const offset = Math.max(left - bounds.x, Math.min(0, right - bounds.x - bounds.width));
          if (offset) label.setAttribute('x', box.x + box.width / 2 + offset);
        }
      }
      note.annotation = label;
    }
  }
  for (const [hand,id] of [['right','pitchRight'],['left','pitchLeft']]) {
    const output = $(id);
    if (output.textContent !== labels[hand]) {
      output.textContent = labels[hand];
      output.title = labels[hand];
    }
  }
}
// Measure each phrase offscreen at the width it will occupy in the continuous score.
function engravePhrase(bars, width) {
  const bothHands = ['right','left'];
  const activeHands = bothHands.filter(handEnabled);
  const hands = activeHands.length ? activeHands : bothHands;
  const staffEvents = activeHands.length ? events : pieceEvents;
  const segments = {left:[], right:[]};
  const abc = ['X:1', 'M:' + (songMeta.meter || '4/4'), 'L:1/8',
    hands.length === 2 ? '%%score {right left}' : '', 'K:C',
    ...hands.flatMap(hand => ['V:' + hand + ' clef=' + (hand === 'left' ? 'bass' : 'treble'),
      bars.map(bar => staffBar(bar, hand, segments[hand], staffEvents)).join(' ')])].join('\n');
  const surface = document.createElement('div');
  const staging = document.createElement('div');
  staging.style.cssText = 'position:fixed;left:-100000px;top:0;visibility:hidden;pointer-events:none;width:' + (width + 30) + 'px';
  staging.append(surface);
  document.body.append(staging);
  let tune, targets;
  try {
    [tune] = ABCJS.renderAbc(surface, abc, {add_classes:true, responsive:'resize',
      staffwidth:width, wrap:{minSpacing:1.6}, paddingtop:24, paddingbottom:24});
    targets = addMeasureTargets(surface, bars);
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
  return {surface, notes, systems, targets};
}

function phraseLayout(row, width) {
  const page = engravePhrase(chords.filter(bar => bar.row === row), width);
  page.surface.classList.add('score-page');
  page.surface.dataset.row = row;
  for (const system of page.systems)
    system.group = page.surface.querySelector('.abcjs-staff-wrapper.' + system.id);
  return page;
}

// Each configuration owns one layout. Pages are engraved offscreen and the
// practice paper appears in a single DOM update after the last phrase is ready.
let scoreLayout = null;
let preparingScore = null;
let backgroundLayout = null;

function setScoreLoading(readyCount, total, error = null) {
  const ready = !error && readyCount === total;
  const progress = $('paperProgress');
  $('scorePanel').setAttribute('aria-busy', String(!ready && !error));
  progress.hidden = ready;
  progress.textContent = error
    ? 'No se pudo preparar la partitura. ' + error.message + ' Pulsa Reproducir para reintentar.'
    : ready ? '' : 'Preparando partitura · ' + readyCount + ' de ' + total + ' frases';
}

function currentLayout() {
  const width = Math.max(240, $('staffView').clientWidth - 30);
  if (!scoreLayout || scoreLayout.events !== events || scoreLayout.width !== width) {
    const rows = [...new Set(chords.map(chord => chord.row))];
    scoreLayout = {width, events, rows, pages:new Map(), mounted:false, error:null};
    $('staffView').replaceChildren();
    markStaffMeasure(null);
    scoreNotes = [];
    setScoreSystems([]);
    scoreViewKey = '';
    setScoreLoading(0, rows.length);
  }
  return scoreLayout;
}

function preparePage(layout, row) {
  try {
    layout.pages.set(row, phraseLayout(row, layout.width));
    if (layout.pages.size === layout.rows.length) {
      const paper = document.createDocumentFragment();
      const systems = [];
      for (const r of layout.rows) {
        const page = layout.pages.get(r);
        paper.append(page.surface);
        systems.push(...page.systems);
      }
      $('staffView').replaceChildren(paper);
      setScoreSystems(systems);
      followScoreSystem(Math.min(total, current()));
      layout.mounted = true;
    }
    setScoreLoading(layout.pages.size, layout.rows.length);
  } catch (error) {
    layout.error = error;
    setScoreLoading(layout.pages.size, layout.rows.length, error);
    throw error;
  }
}

function scorePlaybackReady(index) {
  return !$('scorePanel').hidden && !!chords[index] && currentLayout().mounted;
}

function yieldForScore() {
  return new Promise(resolve => {
    if (window.requestIdleCallback) requestIdleCallback(resolve, {timeout:150});
    else setTimeout(resolve, 16);
  });
}

async function prepareScorePlayback(index, stillWanted, onProgress) {
  if (!chords[index] || $('scorePanel').hidden) return false;
  // Only an explicit playback attempt retries a failed engraving.
  if (scoreLayout?.error) scoreLayout = null;
  const layout = currentLayout();
  const job = {};
  preparingScore = job;
  const valid = () => preparingScore === job && stillWanted() &&
    !$('scorePanel').hidden && currentLayout() === layout;
  try {
    onProgress?.(layout.pages.size, layout.rows.length);
    for (const row of layout.rows) {
      if (layout.pages.has(row)) continue;
      await yieldForScore();
      if (!valid()) return false;
      preparePage(layout, row);
      onProgress?.(layout.pages.size, layout.rows.length);
    }
    return valid();
  } finally {
    if (preparingScore === job) preparingScore = null;
  }
}

function queuePausedLayout(layout) {
  if (backgroundLayout || preparingScore || playing || layout.error || layout.mounted) return;
  backgroundLayout = layout;
  yieldForScore().then(() => {
    backgroundLayout = null;
    if (playing || preparingScore || $('scorePanel').hidden || currentLayout() !== layout) return;
    const row = layout.rows.find(r => !layout.pages.has(r));
    if (row === undefined) return;
    try {
      preparePage(layout, row);
      queuePausedLayout(layout);
    } catch {
      // preparePage already displayed a retryable error. The frame loop stays alive.
    }
  });
}

let repeatPreview = null;
function showRepeatPreview(layout) {
  const repeat = playing ? loopRange : null;
  if (repeatPreview?.phrase === repeat && repeatPreview?.layout === layout) return;
  if (repeatPreview) {
    repeatPreview.element.remove();
    repeatPreview = null;
    scoreLayoutDirty = true;
  }
  if (!repeat || !layout.pages.has(repeat.row)) return;
  const source = layout.pages.get(repeat.row).surface;
  const element = document.createElement('div');
  element.className = 'score-repeat-preview';
  element.inert = true;
  element.setAttribute('aria-hidden', 'true');
  const caption = document.createElement('p');
  caption.textContent = 'Repetición · ' + repeat.label;
  const copy = source.cloneNode(true);
  for (const annotation of copy.querySelectorAll('.score-pitch-label')) annotation.remove();
  for (const note of copy.querySelectorAll('.sounding-left,.sounding-right'))
    note.classList.remove('sounding-left','sounding-right');
  for (const target of copy.querySelectorAll('.score-measure')) target.remove();
  element.append(caption, copy);
  source.after(element);
  repeatPreview = {layout, phrase:repeat, element};
  scoreLayoutDirty = true;
}
function displayScore(index, beat=current()) {
  if ($('scorePanel').hidden || !chords.length) return;
  const layout = currentLayout();
  if (!layout.mounted) {
    queuePausedLayout(layout);
    return;
  }
  const row = chords[index].row;
  const key = row + '/' + layout.width;
  if (scoreViewKey !== key) {
    for (const note of scoreNotes) {
      if (!note.active) continue;
      note.active = false;
      note.group.classList.remove('sounding-' + note.hand);
      note.annotation?.remove();
      note.annotation = null;
    }
    scoreViewKey = key;
    $('scoreCaption').textContent = phrases[row].label;
    scoreNotes = layout.pages.get(row).notes;
  }
  showRepeatPreview(layout);
  markStaffMeasure(layout.pages.get(row).targets.get(chords[index]));
  highlightScore(beat);
}
