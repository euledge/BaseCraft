const NAME = 'player'
const PRESET = 'cat'
const KEY = 'ArrowLeft'
const pos = { X: 200, Y: 200 }
const points = { X1: 0, Y1: 0, X2: 100, Y2: 100 }
const COLOR = '#24365e'

// Parameter order follows the runtime calls. Numeric defaults also seed toolbox shadows.
export const defaults: Record<string, Record<string, string | number>> = {
  bc_event_setup: {},
  bc_event_draw: {},
  bc_event_key_pressed: { KEY },
  bc_event_pointer_pressed: {},
  bc_sprite_create: { NAME, PRESET, ...pos, SIZE: 64 },
  bc_sprite_move: { NAME, DX: 2, DY: 0 },
  bc_sprite_set_pos: { NAME, ...pos },
  bc_sprite_get_pos: { NAME, AXIS: 'x' },
  bc_sprite_set_appearance: { NAME, PRESET },
  bc_sprite_set_size: { NAME, SIZE: 64 },
  bc_sprite_clamp_edge: { NAME },
  bc_sprite_set_velocity: { NAME, VX: 2, VY: 1 },
  bc_sprite_bounce_edge: { NAME },
  bc_sprite_remove: { NAME },
  bc_collision_hit: { A: NAME, B: 'enemy' },
  bc_collision_edge: { NAME, EDGE: 'any' },
  bc_collision_distance: points,
  bc_collision_near: { ...points, THRESHOLD: 50 },
  bc_input_key_down: { KEY },
  bc_input_pointer_pos: { AXIS: 'x' },
  bc_input_pointer_down: {},
  bc_draw_background: { COLOR: '#dff6ff' },
  bc_draw_circle: { ...pos, DIAMETER: 50, COLOR },
  bc_draw_rect: { ...pos, WIDTH: 100, HEIGHT: 50, COLOR },
  bc_draw_text: { TEXT: 'こんにちは！BaseCraft', X: 70, Y: 90, SIZE: 24, COLOR },
  bc_sound_play: { EFFECT: 'coin', VOLUME: 60 },
  bc_sound_melody: { NOTES: 'C4:0.2 E4:0.2 G4:0.3', VOLUME: 60 },
  bc_highscore_save: { KEY: 'best', VALUE: 0 },
  bc_highscore_get: { KEY: 'best', DEFAULT: 0 },
  bc_speech_say: { TEXT: 'やったね！', RATE: 1 },
  bc_score_set: { VALUE: 0 },
  bc_score_add: { DELTA: 1 },
  bc_score_get: {},
  bc_score_draw: { X: 10, Y: 30 },
  bc_timer_start: { SECONDS: 30 },
  bc_timer_remaining: {},
  bc_timer_draw: { X: 280, Y: 30 },
  bc_math_random: { MIN: 1, MAX: 5 },
}

export const outputs: Record<string, string> = {
  bc_sprite_get_pos: 'Number',
  bc_collision_hit: 'Boolean',
  bc_collision_edge: 'Boolean',
  bc_collision_distance: 'Number',
  bc_collision_near: 'Boolean',
  bc_input_key_down: 'Boolean',
  bc_input_pointer_pos: 'Number',
  bc_input_pointer_down: 'Boolean',
  bc_highscore_get: 'Number',
  bc_score_get: 'Number',
  bc_timer_remaining: 'Number',
  bc_math_random: 'Number',
}

export const STEP_UP_ONLY_BLOCK_TYPES: ReadonlySet<string> = new Set([
  'bc_sound_play',
  'bc_sound_melody',
  'bc_highscore_save',
  'bc_highscore_get',
  'bc_speech_say',
  'bc_sprite_set_velocity',
  'bc_sprite_bounce_edge',
  'bc_collision_distance',
  'bc_collision_near',
  'controls_whileUntil',
  'controls_for',
])
