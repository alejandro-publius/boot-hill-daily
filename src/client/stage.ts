// Open Desert Canyon Combat Stage (Sundown Mesa HD-2D Tactical Arena).
// Renders handcrafted 24x24 16-bit pixel-art Cowboy & Wizard full-body sprites,
// floating segmented tactical HP bars, 45-degree weapon/class diamonds,
// canyon tile grid + dotted projectile trajectory arcs, and signature attack VFX
// with zero external URLs.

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

interface CowboyPalette {
  hatDark: string;
  hatMain: string;
  hatLight: string;
  band: string;
  scarf: string;
  coatDark: string;
  coatMain: string;
  vest: string;
}

function cowboyPalette(crest: ArchetypeDef['crest']): CowboyPalette {
  switch (crest) {
    case 'star': // High Noon Sheriff
      return {
        hatDark: '#b47b2a',
        hatMain: '#ebd09a',
        hatLight: '#fff7e0',
        band: '#92400e',
        scarf: '#eab308',
        coatDark: '#1e1b2e',
        coatMain: '#332d4a',
        vest: '#7c2d12',
      };
    case 'compass': // Mesa Scout
      return {
        hatDark: '#7c4a1d',
        hatMain: '#b87638',
        hatLight: '#e7b374',
        band: '#0d9488',
        scarf: '#14b8a6',
        coatDark: '#3f2514',
        coatMain: '#693f22',
        vest: '#0f766e',
      };
    case 'crosshair': // Deadeye Gunslinger
      return {
        hatDark: '#18181b',
        hatMain: '#32323a',
        hatLight: '#52525e',
        band: '#b45309',
        scarf: '#a855f7',
        coatDark: '#1c1917',
        coatMain: '#2f2926',
        vest: '#44403c',
      };
    default: // Outlaw Billy ('bullet')
      return {
        hatDark: '#854d1e',
        hatMain: '#c87d32',
        hatLight: '#f3b768',
        band: '#7f1d1d',
        scarf: '#dc2626',
        coatDark: '#3e2010',
        coatMain: '#63351b',
        vest: '#29170e',
      };
  }
}

interface WizardPalette {
  hatDark: string;
  hatMain: string;
  hatLight: string;
  eye: string;
  trim: string;
  beard: string;
  robeDark: string;
  robeMain: string;
}

function wizardPalette(crest: ArchetypeDef['crest']): WizardPalette {
  switch (crest) {
    case 'wave': // Veiled Tidecaller
      return {
        hatDark: '#0c4a6e',
        hatMain: '#0284c7',
        hatLight: '#38bdf8',
        eye: '#bae6fd',
        trim: '#5eead4',
        beard: '#7dd3fc',
        robeDark: '#082f49',
        robeMain: '#0369a1',
      };
    case 'rune': // Rune Cannonier
      return {
        hatDark: '#311068',
        hatMain: '#5b21b6',
        hatLight: '#8b5cf6',
        eye: '#38bdf8',
        trim: '#38bdf8',
        beard: '#e2e8f0',
        robeDark: '#1e1b4b',
        robeMain: '#4338ca',
      };
    case 'lantern': // Lantern Wraith
      return {
        hatDark: '#17131f',
        hatMain: '#2e243d',
        hatLight: '#53436b',
        eye: '#fde047',
        trim: '#f59e0b',
        beard: '#9ca3af',
        robeDark: '#120f18',
        robeMain: '#271e36',
      };
    default: // Saloon Hexer ('orb')
      return {
        hatDark: '#3b0764',
        hatMain: '#7e22ce',
        hatLight: '#c084fc',
        eye: '#f5d0fe',
        trim: '#ffd678',
        beard: '#f1f5f9',
        robeDark: '#2e054e',
        robeMain: '#581c87',
      };
  }
}

export function renderFighterPortraitSvg(
  faction: Faction,
  crest: ArchetypeDef['crest'],
  mirrored = false,
): string {
  const flip = mirrored ? 'transform="scale(-1,1) translate(-24,0)"' : '';
  const OL = '#140905';

  if (faction === 'cowboy') {
    const p = cowboyPalette(crest);
    const eyeFill = crest === 'crosshair' ? '#ffd678' : OL;

    const chestDetail =
      crest === 'star'
        ? `<rect x="11" y="12" width="2" height="2" fill="#ffd678"/><rect x="12" y="11" width="1" height="1" fill="#fffbeb"/>`
        : crest === 'compass'
          ? `<rect x="7" y="11" width="6" height="1" fill="#2dd4bf"/><rect x="8" y="12" width="4" height="1" fill="#ffd678"/>`
          : crest === 'crosshair'
            ? `<rect x="9" y="11" width="1" height="1" fill="#cbd5e1"/><rect x="10" y="12" width="1" height="1" fill="#cbd5e1"/><rect x="11" y="13" width="1" height="1" fill="#cbd5e1"/><rect x="12" y="14" width="1" height="1" fill="#ffd678"/>`
            : `<rect x="12" y="12" width="1" height="1" fill="#ffd678"/><rect x="12" y="14" width="1" height="1" fill="#ffd678"/>`;

    const weaponPixels =
      crest === 'compass'
        ? `
          <!-- Repeating Carbine Rifle -->
          <rect x="15" y="10" width="9" height="3" fill="${OL}"/>
          <rect x="15" y="12" width="3" height="1" fill="#9a3412"/>
          <rect x="18" y="11" width="2" height="1" fill="#f59e0b"/>
          <rect x="20" y="11" width="4" height="1" fill="#e2e8f0"/>
          <rect x="23" y="10" width="1" height="1" fill="#ffd678"/>
        `
        : crest === 'star'
          ? `
          <!-- Golden Sheriff Peacekeeper -->
          <rect x="16" y="10" width="8" height="4" fill="${OL}"/>
          <rect x="17" y="12" width="1" height="2" fill="#fef3c7"/>
          <rect x="18" y="11" width="5" height="1" fill="#ffd678"/>
          <rect x="19" y="10" width="4" height="1" fill="#fffbeb"/>
        `
          : crest === 'crosshair'
            ? `
          <!-- Scoped Deadeye Longbarrel -->
          <rect x="15" y="9" width="9" height="4" fill="${OL}"/>
          <rect x="19" y="9" width="3" height="1" fill="#334155"/>
          <rect x="21" y="9" width="1" height="1" fill="#ffd678"/>
          <rect x="16" y="12" width="2" height="1" fill="#78350f"/>
          <rect x="18" y="11" width="6" height="1" fill="#cbd5e1"/>
        `
            : `
          <!-- Classic Six-Shooter Revolver -->
          <rect x="16" y="10" width="7" height="4" fill="${OL}"/>
          <rect x="17" y="12" width="1" height="2" fill="#9a3412"/>
          <rect x="18" y="11" width="2" height="2" fill="#94a3b8"/>
          <rect x="20" y="11" width="3" height="1" fill="#f8fafc"/>
          <rect x="22" y="10" width="1" height="1" fill="#ffd678"/>
        `;

    return `
      <svg class="fighter-svg pixel-sprite" viewBox="0 0 24 24" width="56" height="56" shape-rendering="crispEdges" aria-hidden="true">
        <g ${flip}>
          <!-- Ground Contact Shadow -->
          <rect x="4" y="22" width="13" height="1" fill="#090402" opacity="0.55"/>
          <rect x="6" y="23" width="9" height="1" fill="#090402" opacity="0.3"/>

          <!-- Stetson Hat Outline & Shading -->
          <rect x="7" y="1" width="7" height="1" fill="${OL}"/>
          <rect x="6" y="2" width="9" height="2" fill="${OL}"/>
          <rect x="3" y="4" width="15" height="2" fill="${OL}"/>
          <rect x="7" y="2" width="3" height="2" fill="${p.hatLight}"/>
          <rect x="10" y="2" width="1" height="2" fill="${p.hatDark}"/>
          <rect x="11" y="2" width="3" height="2" fill="${p.hatMain}"/>
          <rect x="7" y="4" width="7" height="1" fill="${p.band}"/>
          <rect x="12" y="4" width="1" height="1" fill="#ffd678"/>
          <rect x="4" y="5" width="13" height="1" fill="${p.hatMain}"/>
          <rect x="4" y="4" width="2" height="1" fill="${p.hatLight}"/>
          <rect x="15" y="4" width="2" height="1" fill="${p.hatLight}"/>

          <!-- Head, Sunlit Face & Gunfighter Eye -->
          <rect x="6" y="6" width="9" height="3" fill="${OL}"/>
          <rect x="6" y="6" width="2" height="3" fill="#3b1d0e"/>
          <rect x="8" y="6" width="6" height="2" fill="#f6d2ad"/>
          <rect x="8" y="8" width="6" height="1" fill="#daa679"/>
          <rect x="11" y="7" width="1" height="1" fill="#fff7ed"/>
          <rect x="12" y="7" width="1" height="1" fill="${eyeFill}"/>

          <!-- Bandana / Kerchief -->
          <rect x="5" y="9" width="10" height="2" fill="${OL}"/>
          <rect x="6" y="9" width="8" height="1" fill="${p.scarf}"/>
          <rect x="9" y="10" width="4" height="1" fill="${p.scarf}"/>

          <!-- Duster Coat, Waistcoat, Gunbelt & Wind-Blown Tail -->
          <rect x="5" y="11" width="10" height="7" fill="${OL}"/>
          <rect x="3" y="15" width="3" height="4" fill="${OL}"/>
          <rect x="6" y="11" width="3" height="7" fill="${p.coatMain}"/>
          <rect x="4" y="16" width="2" height="2" fill="${p.coatDark}"/>
          <rect x="9" y="11" width="5" height="5" fill="${p.vest}"/>
          ${chestDetail}
          <rect x="7" y="16" width="7" height="1" fill="#24120a"/>
          <rect x="11" y="16" width="2" height="1" fill="#ffd678"/>
          <rect x="8" y="17" width="2" height="2" fill="#452212"/>

          <!-- Boots & Brass Heel Spurs -->
          <rect x="6" y="18" width="4" height="4" fill="${OL}"/>
          <rect x="11" y="18" width="5" height="4" fill="${OL}"/>
          <rect x="7" y="18" width="2" height="2" fill="#332722"/>
          <rect x="12" y="18" width="2" height="2" fill="#3f312b"/>
          <rect x="7" y="20" width="2" height="2" fill="#5c3317"/>
          <rect x="12" y="20" width="3" height="2" fill="#6e3d1c"/>
          <rect x="6" y="21" width="1" height="1" fill="#ffd678"/>

          <!-- Extended Gun Arm & Archetype Firearm -->
          <rect x="14" y="11" width="3" height="2" fill="${p.coatMain}"/>
          <rect x="16" y="12" width="1" height="1" fill="#f6d2ad"/>
          ${weaponPixels}
        </g>
      </svg>
    `;
  }

  // Full-Body 24x24 16-Bit Pixel-Art Wizard Sprite
  const p = wizardPalette(crest);
  const staffFocus =
    crest === 'wave'
      ? `
        <!-- Coral-Gold Tide Trident & Frost Gem -->
        <rect x="16" y="4" width="6" height="5" fill="${OL}"/>
        <rect x="16" y="5" width="1" height="3" fill="#ffd678"/>
        <rect x="21" y="5" width="1" height="3" fill="#ffd678"/>
        <rect x="17" y="7" width="4" height="1" fill="#ffd678"/>
        <rect x="18" y="4" width="2" height="3" fill="#38bdf8"/>
        <rect x="19" y="5" width="1" height="1" fill="#ffffff"/>
      `
      : crest === 'rune'
        ? `
        <!-- Arcane Rune-Cannon Staff Head -->
        <rect x="16" y="4" width="7" height="5" fill="${OL}"/>
        <rect x="17" y="6" width="5" height="2" fill="#ffd678"/>
        <rect x="19" y="4" width="3" height="2" fill="#38bdf8"/>
        <rect x="20" y="5" width="1" height="1" fill="#ffffff"/>
        <rect x="22" y="3" width="1" height="1" fill="#fde047"/>
      `
        : crest === 'lantern'
          ? `
        <!-- Forged Iron Crook & Swinging Soul-Lantern -->
        <rect x="18" y="4" width="5" height="7" fill="${OL}"/>
        <rect x="18" y="5" width="4" height="1" fill="#94a3b8"/>
        <rect x="20" y="7" width="3" height="3" fill="#f59e0b"/>
        <rect x="21" y="8" width="1" height="1" fill="#ffffff"/>
        <rect x="20" y="10" width="3" height="1" fill="#ffd678"/>
      `
          : `
        <!-- Levitating Magenta-Violet Hex Orb & Sparkles -->
        <rect x="16" y="4" width="6" height="5" fill="${OL}"/>
        <rect x="17" y="8" width="4" height="1" fill="#ffd678"/>
        <rect x="17" y="5" width="4" height="3" fill="#d946ef"/>
        <rect x="18" y="5" width="2" height="2" fill="#f5d0fe"/>
        <rect x="18" y="5" width="1" height="1" fill="#ffffff"/>
        <rect x="15" y="3" width="1" height="1" fill="#fde047"/>
        <rect x="22" y="5" width="1" height="1" fill="#e879f9"/>
      `;

  return `
    <svg class="fighter-svg pixel-sprite" viewBox="0 0 24 24" width="56" height="56" shape-rendering="crispEdges" aria-hidden="true">
      <g ${flip}>
        <!-- Ground Contact Shadow -->
        <rect x="4" y="22" width="14" height="1" fill="#090402" opacity="0.55"/>
        <rect x="6" y="23" width="10" height="1" fill="#090402" opacity="0.3"/>

        <!-- Crooked Pointed Archmage Hat -->
        <rect x="5" y="0" width="4" height="2" fill="${OL}"/>
        <rect x="7" y="1" width="5" height="2" fill="${OL}"/>
        <rect x="6" y="3" width="8" height="2" fill="${OL}"/>
        <rect x="3" y="5" width="14" height="2" fill="${OL}"/>
        <rect x="6" y="1" width="2" height="1" fill="${p.hatLight}"/>
        <rect x="8" y="2" width="3" height="1" fill="${p.hatMain}"/>
        <rect x="7" y="3" width="3" height="1" fill="${p.hatLight}"/>
        <rect x="10" y="3" width="3" height="1" fill="${p.hatDark}"/>
        <rect x="7" y="4" width="6" height="1" fill="${p.trim}"/>
        <rect x="11" y="4" width="2" height="1" fill="#fffbeb"/>
        <rect x="4" y="5" width="12" height="1" fill="${p.hatMain}"/>

        <!-- Shadowed Face, Glowing Spell Eye & Flowing Beard/Veil -->
        <rect x="6" y="6" width="8" height="4" fill="${OL}"/>
        <rect x="7" y="6" width="6" height="3" fill="#1e0b36"/>
        <rect x="11" y="7" width="2" height="1" fill="${p.eye}"/>
        <rect x="9" y="9" width="5" height="2" fill="${p.beard}"/>
        <rect x="10" y="11" width="4" height="2" fill="${p.beard}"/>

        <!-- Layered Arcane Battle-Robes & Rune Tabard -->
        <rect x="5" y="10" width="10" height="8" fill="${OL}"/>
        <rect x="4" y="17" width="12" height="5" fill="${OL}"/>
        <rect x="6" y="10" width="3" height="8" fill="${p.robeDark}"/>
        <rect x="9" y="11" width="5" height="10" fill="${p.robeMain}"/>
        <rect x="5" y="18" width="4" height="3" fill="${p.robeMain}"/>
        <rect x="11" y="13" width="2" height="8" fill="${p.trim}"/>
        <rect x="6" y="20" width="9" height="1" fill="${p.trim}"/>
        <rect x="7" y="21" width="2" height="1" fill="#1e1b4b"/>
        <rect x="12" y="21" width="2" height="1" fill="#1e1b4b"/>

        <!-- Outstretched Arm, Tall Staff Shaft & Arcane Focus -->
        <rect x="14" y="11" width="4" height="2" fill="${p.robeMain}"/>
        <rect x="17" y="8" width="3" height="14" fill="${OL}"/>
        <rect x="18" y="9" width="1" height="13" fill="#d97706"/>
        <rect x="17" y="12" width="1" height="1" fill="#fde68a"/>
        ${staffFocus}
      </g>
    </svg>
  `;
}

export function renderHeartsHtml(
  heartsLeft: number,
  shatteringIndex: number | null = null,
  side: 'you' | 'foe' = 'you',
): string {
  const clamped = Math.max(0, Math.min(3, heartsLeft));
  const segs = [0, 1, 2]
    .map((idx) => {
      if (shatteringIndex === idx) {
        return `<span class="heart-pip hp-seg heart-shatter" aria-hidden="true"></span>`;
      }
      const full = idx < clamped;
      return `<span class="heart-pip hp-seg ${full ? 'is-full' : 'is-empty'} seg-${side}" aria-hidden="true"></span>`;
    })
    .join('');
  return `<span class="hp-seg-track track-${side}" aria-hidden="true">${segs}</span>`;
}

function renderClassDiamondSvg(
  faction: Faction,
  tier: 1 | 2 | 3,
  boosted: boolean,
): string {
  const pips = [1, 2, 3]
    .map(
      (idx) =>
        `<span class="diamond-pip ${idx <= tier ? 'is-lit' : ''}"></span>`,
    )
    .join('');

  const iconSvg =
    faction === 'cowboy'
      ? tier >= 3
        ? `<!-- Gatling / Triple Barrel Icon -->
           <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
             <rect x="2" y="4" width="11" height="2" fill="currentColor"/>
             <rect x="2" y="7" width="12" height="2" fill="currentColor"/>
             <rect x="2" y="10" width="11" height="2" fill="currentColor"/>
             <rect x="4" y="3" width="2" height="10" fill="#fff7ed"/>
           </svg>`
        : `<!-- Six-Shooter / Rifle Icon -->
           <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
             <path d="M2,9 L5,9 L6,6 L14,6 L14,8.5 L8,8.5 L6.5,12 L4,12 Z" fill="currentColor"/>
           </svg>`
      : `<!-- Arcane Staff / Rune Bolt Icon -->
         <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
           <polygon points="8,2 13,7 8,12 3,7" fill="currentColor"/>
           <circle cx="8" cy="7" r="2" fill="#ffffff"/>
         </svg>`;

  return `
    <div class="class-diamond faction-${faction} tier-${tier} ${boosted ? 'is-boosted' : ''}" aria-hidden="true">
      <div class="diamond-frame">
        <div class="diamond-glyph">${iconSvg}</div>
      </div>
      <div class="diamond-pips">${pips}</div>
    </div>
  `;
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
  previewTier?: 1 | 2 | 3;
  hasStealActive?: boolean;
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

  const youTier: 1 | 2 | 3 =
    youAttacking && props.activeAttack
      ? props.activeAttack.tier
      : (props.previewTier ?? 1);
  const stealBoost = Boolean(props.hasStealActive);

  const youClasses = [
    'fighter-pod',
    'pod-you',
    youStepping ? 'is-stepping' : '',
    youAttacking ? 'is-attacking' : '',
    youHit ? 'is-hit' : '',
    stealBoost ? 'has-steal-aura' : '',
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
    <section class="duel-stage canyon-arena ${heavyShake ? 'stage-shake' : ''} ${stealBoost ? 'steal-locked' : ''}" aria-label="Saloon Standoff Stage">
      <!-- Atmospheric Sunbeams & Canyon Tactical Tile Grid -->
      <div class="canyon-sunbeams" aria-hidden="true"></div>
      <svg class="canyon-grid-svg" viewBox="0 0 360 72" preserveAspectRatio="none" aria-hidden="true">
        <!-- Subtle desert floor '+' tactical markers -->
        <g stroke="rgba(255,234,186,0.24)" stroke-width="1">
          <path d="M52,52 h8 M56,48 v8 M116,52 h8 M120,48 v8 M176,52 h8 M180,48 v8 M236,52 h8 M240,48 v8 M298,52 h8 M302,48 v8"/>
          <path d="M84,63 h8 M88,59 v8 M180,63 h8 M184,59 v8 M268,63 h8 M272,59 v8"/>
        </g>
        <!-- Dotted tactical projectile sightline across the canyon -->
        <path class="canyon-sightline ${stealBoost ? 'is-steal-arc' : ''}" d="M 86 42 Q 180 ${stealBoost ? '16' : '26'} 274 42" fill="none"/>
      </svg>

      <!-- Floating Open-Sky Header (Nameplates + Wave/Round Banner) -->
      <div class="stage-sky-hud">
        <div class="fighter-meta meta-left">
          <div class="fighter-name">${escapeHtml(props.youName)}</div>
          <div class="fighter-sub">${escapeHtml(props.youSubtitle)}</div>
        </div>

        <div class="stage-center-sky">
          <div class="stage-pips-row">${props.roundPipsHtml}</div>
          <div class="stage-callout ${props.animPhase !== 'idle' || stealBoost ? 'is-live' : ''}">
            ${escapeHtml(props.statusBanner)}
          </div>
        </div>

        <div class="fighter-meta meta-right">
          <div class="fighter-name">${escapeHtml(props.foeName)}</div>
          <div class="fighter-sub">${escapeHtml(props.foeSubtitle)}</div>
        </div>
      </div>

      <!-- Open Desert Canyon Combat Floor (Full-Body Pixel Sprites + Floating HP Bars + 45° Diamonds) -->
      <div class="stage-arena-floor">
        <div class="${youClasses}">
          ${renderClassDiamondSvg(props.youFaction, youTier, stealBoost)}
          <div class="fighter-actor">
            <div class="hearts-row hp-float" aria-label="${props.youHearts} hearts left">
              ${renderHeartsHtml(props.youHearts, youShatterIdx, 'you')}
            </div>
            <div class="fighter-avatar-wrap">
              <span class="fighter-ground-tile tile-you" aria-hidden="true"></span>
              ${stealBoost ? '<span class="light-pillar" aria-hidden="true"></span>' : ''}
              ${renderFighterPortraitSvg(props.youFaction, props.youCrest, false)}
              ${youHit ? '<span class="dmg-pop">-1 HP</span>' : ''}
            </div>
          </div>
        </div>

        <div class="stage-clash-lane">
          ${
            props.animPhase === 'clash'
              ? renderAttackFxHtml(props.activeAttack, props.clashWinner)
              : ''
          }
        </div>

        <div class="${foeClasses}">
          <div class="fighter-actor">
            <div class="hearts-row hearts-right hp-float" aria-label="${props.foeHearts} hearts left">
              ${renderHeartsHtml(props.foeHearts, foeShatterIdx, 'foe')}
            </div>
            <div class="fighter-avatar-wrap">
              <span class="fighter-ground-tile tile-foe" aria-hidden="true"></span>
              ${renderFighterPortraitSvg(props.foeFaction, props.foeCrest, true)}
              ${foeHit ? '<span class="dmg-pop">-1 HP</span>' : ''}
            </div>
          </div>
          ${renderClassDiamondSvg(props.foeFaction, 2, false)}
        </div>
      </div>
    </section>
  `;
}
