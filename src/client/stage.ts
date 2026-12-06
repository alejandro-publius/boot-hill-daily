// Pure SVG/HTML Cowboy vs. Wizard Turn-Based Duel Stage.
// Renders fighter silhouettes, 3-Heart HP bars, round scoreboard pips,
// turn-phase callouts, and animated signature attack projectiles (zero external URLs).

import { type ArchetypeDef, type SignatureAttack } from '../shared/duel.ts';
import type { Faction } from '../shared/protocol.ts';

export type TurnAnimPhase = 'idle' | 'you_draw' | 'foe_draw' | 'clash' | 'done';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function renderFighterPortraitSvg(
  faction: Faction,
  crest: ArchetypeDef['crest'],
  mirrored = false,
): string {
  const flip = mirrored ? 'transform="scale(-1,1) translate(-44,0)"' : '';
  if (faction === 'cowboy') {
    const badge =
      crest === 'star'
        ? '<polygon points="22,27 23.6,30.5 27.4,30.8 24.5,33.2 25.4,36.8 22,34.8 18.6,36.8 19.5,33.2 16.6,30.8 20.4,30.5" fill="#ffd678"/>'
        : crest === 'crosshair'
          ? '<circle cx="22" cy="32" r="4" fill="none" stroke="#ffd678" stroke-width="1.4"/><line x1="22" y1="26" x2="22" y2="38" stroke="#ffd678" stroke-width="1.2"/><line x1="16" y1="32" x2="28" y2="32" stroke="#ffd678" stroke-width="1.2"/>'
          : crest === 'compass'
            ? '<polygon points="22,27 25,32 22,37 19,32" fill="#ffd678"/>'
            : '<circle cx="22" cy="32" r="2.6" fill="#ffd678"/>';
    return `
      <svg class="fighter-svg" viewBox="0 0 44 44" width="38" height="38" aria-hidden="true">
        <g ${flip}>
          <!-- Stetson Hat -->
          <ellipse cx="20" cy="14" rx="15" ry="3.2" fill="#c88728"/>
          <path d="M11,14 L14,5 L20,7 L25,5 L28,14 Z" fill="#e4ae56"/>
          <!-- Head & Bandana -->
          <circle cx="20" cy="19.5" r="5.2" fill="#f6dfc0"/>
          <polygon points="14,24 26,24 20,30" fill="#bf2622"/>
          <!-- Duster Coat -->
          <path d="M10,39 L13,24 L27,24 L30,39 Z" fill="#5c3419" stroke="#e4ae56" stroke-width="1"/>
          ${badge}
          <!-- Six-Shooter Barrel -->
          <rect x="29" y="24" width="11" height="3.4" rx="1" fill="#ffd678"/>
          <rect x="27" y="25.5" width="4" height="5.5" rx="1" fill="#8c5828"/>
        </g>
      </svg>
    `;
  }

  const glyph =
    crest === 'lantern'
      ? '<rect x="33" y="22" width="6" height="8" rx="1.5" fill="#ffd678" stroke="#e9d5ff" stroke-width="1"/>'
      : crest === 'rune'
        ? '<polygon points="36,16 40,21 36,26 32,21" fill="#38bdf8" stroke="#e9d5ff" stroke-width="1"/>'
        : crest === 'wave'
          ? '<circle cx="36" cy="21" r="4.2" fill="#38bdf8"/>'
          : '<circle cx="36" cy="21" r="3.8" fill="#c084fc"/>';

  return `
    <svg class="fighter-svg" viewBox="0 0 44 44" width="38" height="38" aria-hidden="true">
      <g ${flip}>
        <!-- Pointed Archmage Hat -->
        <ellipse cx="19" cy="15" rx="14" ry="3" fill="#6b21a8"/>
        <polygon points="10,15 19,2 28,15" fill="#9333ea"/>
        <!-- Face & Beard -->
        <circle cx="19" cy="19.5" r="4.8" fill="#ede9fe"/>
        <polygon points="15,21 23,21 19,29" fill="#f8fafc"/>
        <!-- Arcane Robe -->
        <path d="M9,39 L13,24 L25,24 L29,39 Z" fill="#3b0764" stroke="#c084fc" stroke-width="1"/>
        <!-- Spell Staff + Crystal -->
        <line x1="32" y1="38" x2="36" y2="21" stroke="#e4ae56" stroke-width="2.2"/>
        ${glyph}
      </g>
    </svg>
  `;
}

export function renderHeartsHtml(heartsLeft: number, shatteringIndex: number | null = null): string {
  const clamped = Math.max(0, Math.min(3, heartsLeft));
  return [0, 1, 2]
    .map((idx) => {
      if (shatteringIndex === idx) {
        return `<span class="heart-pip heart-shatter" aria-hidden="true">💔</span>`;
      }
      const full = idx < clamped;
      return `<span class="heart-pip ${full ? 'is-full' : 'is-empty'}" aria-hidden="true">${
        full ? '❤️' : '🖤'
      }</span>`;
    })
    .join('');
}

export function renderAttackFxHtml(
  attack: SignatureAttack | null,
  attackerSide: 'you' | 'foe' | 'draw' | null,
): string {
  if (attackerSide === 'draw') {
    return `
      <div class="clash-spark-tie" aria-hidden="true">
        <span>⚔️ STANDOFF SPARK!</span>
      </div>
    `;
  }
  if (!attack || !attackerSide) return '';
  const dirCls = attackerSide === 'you' ? 'from-you' : 'from-foe';
  return `
    <div class="attack-fx-layer ${dirCls} vfx-${attack.vfx}" aria-hidden="true">
      <span class="proj-beam"></span>
      <span class="proj-head"></span>
      <span class="impact-ring"></span>
    </div>
  `;
}

export interface DuelStageProps {
  youName: string;
  youSubtitle: string;
  youFaction: Faction;
  youCrest: ArchetypeDef['crest'];
  youHearts: number;
  foeName: string;
  foeSubtitle: string;
  foeFaction: Faction;
  foeCrest: ArchetypeDef['crest'];
  foeHearts: number;
  roundPipsHtml: string;
  animPhase: TurnAnimPhase;
  activeAttack: SignatureAttack | null;
  clashWinner: 'you' | 'foe' | 'draw' | null;
  statusBanner: string;
}

export function renderDuelStageHtml(props: DuelStageProps): string {
  const youStepping = props.animPhase === 'you_draw';
  const foeStepping = props.animPhase === 'foe_draw';
  const youAttacking = props.animPhase === 'clash' && props.clashWinner === 'you';
  const foeAttacking = props.animPhase === 'clash' && props.clashWinner === 'foe';
  const youHit = props.animPhase === 'clash' && props.clashWinner === 'foe';
  const foeHit = props.animPhase === 'clash' && props.clashWinner === 'you';

  const heavyShake =
    props.animPhase === 'clash' &&
    props.activeAttack !== null &&
    props.activeAttack.tier >= 2;

  const youShatterIdx = youHit ? Math.max(0, props.youHearts) : null;
  const foeShatterIdx = foeHit ? Math.max(0, props.foeHearts) : null;

  const youClasses = [
    'fighter-pod',
    'pod-you',
    youStepping ? 'is-stepping' : '',
    youAttacking ? 'is-attacking' : '',
    youHit ? 'is-hit' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const foeClasses = [
    'fighter-pod',
    'pod-foe',
    foeStepping ? 'is-stepping' : '',
    foeAttacking ? 'is-attacking' : '',
    foeHit ? 'is-hit' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return `
    <section class="duel-stage ${heavyShake ? 'stage-shake' : ''}" aria-label="Saloon Standoff Stage">
      <div class="${youClasses}">
        <div class="fighter-avatar-wrap">
          ${renderFighterPortraitSvg(props.youFaction, props.youCrest, false)}
          ${youHit ? '<span class="dmg-pop">-1 ❤️</span>' : ''}
        </div>
        <div class="fighter-meta">
          <div class="fighter-name">${escapeHtml(props.youName)}</div>
          <div class="fighter-sub">${escapeHtml(props.youSubtitle)}</div>
          <div class="hearts-row" aria-label="${props.youHearts} hearts left">
            ${renderHeartsHtml(props.youHearts, youShatterIdx)}
          </div>
        </div>
      </div>

      <div class="stage-center-lane">
        <div class="stage-pips-row">${props.roundPipsHtml}</div>
        <div class="stage-callout ${props.animPhase !== 'idle' ? 'is-live' : ''}">
          ${escapeHtml(props.statusBanner)}
        </div>
        ${
          props.animPhase === 'clash'
            ? renderAttackFxHtml(props.activeAttack, props.clashWinner)
            : ''
        }
      </div>

      <div class="${foeClasses}">
        <div class="fighter-meta meta-right">
          <div class="fighter-name">${escapeHtml(props.foeName)}</div>
          <div class="fighter-sub">${escapeHtml(props.foeSubtitle)}</div>
          <div class="hearts-row hearts-right" aria-label="${props.foeHearts} hearts left">
            ${renderHeartsHtml(props.foeHearts, foeShatterIdx)}
          </div>
        </div>
        <div class="fighter-avatar-wrap">
          ${renderFighterPortraitSvg(props.foeFaction, props.foeCrest, true)}
          ${foeHit ? '<span class="dmg-pop">-1 ❤️</span>' : ''}
        </div>
      </div>
    </section>
  `;
}
