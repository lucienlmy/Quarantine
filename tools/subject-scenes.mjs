// Writes picture jobs that put each subject of a list into a night frame of the corridor itself, lit by the pistol's
// torch: how it would be met, which is how its design should be judged. (A clean front view for model-making is made
// afterwards, only of the ones chosen.)
//   node tools/subject-scenes.mjs <list, e.g. subjects-3> [id,id ...]      writes concepts/jobs/<list>.json
// Then: node ../seeds/night/kit/tools/gen.mjs concepts/jobs/<list>.json --agent stairwell --game stairwell
// Pictures land in concepts/<list>/<id>/. Lay them out with tools/scene-sheet.py <list>.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..').replaceAll('\\', '/');
const list = process.argv[2] ?? 'subjects-3';
const subjects = JSON.parse(readFileSync(`${root}/concepts/${list}.json`, 'utf8'));
const only = process.argv[3]?.split(',');
const FRAME = `${root}/shots/n9/1-corridor.png`;
const HEAD = 'This is a real frame from a chest-worn body camera in a derelict corridor at night; the wearer holds a pistol with a torch on it. Keep the corridor, the windows, the rubble, the gloved hands and pistol, the text in the corner, the darkness and the grain exactly as they are. Add one figure in the corridor, in the torch beam. ';
// Who the figures are. The first set (subjects-2) were people with injuries, in agony, in pale gowns: they read as
// film zombies. What frightens is a face that is wrong in how it is built, that is calm, and that is looking at you.
const WHO = {
  HURT: 'Who it is: one of the subjects of a sleep experiment that never ended, kept awake for years in a ward of this building. A real human being, not a monster: natural anatomy, starved down to sinew and bone but still strong, skin grey-white and waxy with dark veins, filthy. It wears only the rags of a thin, soiled, colourless cotton ward gown hanging off one shoulder, torn open, and nothing on its feet. No props, no mask, nothing carried. ',
  GRIN: 'What it is: something that was once a person and has not slept in decades. It is wasted to grey, leathery, deeply wrinkled skin stretched over bone, and its proportions have gone subtly wrong. The bald head is a little too large for the body, the cranium domed and creased. The eyes have sunk so far back into two huge round black sockets that only a small wet glint shows deep inside each. The nose has collapsed to two holes. The lips have shrunk away for good, leaving a fixed grin that is far too wide for the face, full of long, crowded, yellowed teeth and dark gums. It is not screaming and not in pain: it is grinning, calm, and looking straight into the lens. The neck is thin and corded, the shoulders narrow, the ribs a cage, the belly hollow, the arms and fingers too long, the elbows and knees knobbed. It is bare to the waist and wears only the dark, filthy remains of trousers; nothing pale or clean anywhere on it but the head and the teeth. No props, nothing carried. ',
  WRONG: 'What it is: a man whose head and face have been reshaped by years of what was done to him, so that nothing sits where it should. The skull is hairless, lumpy and too broad, the brow swollen and heavy, the ears shrivelled to stubs. One eye sits lower than the other and is clouded blind white; the other is small, dark and fixed on the lens. The nose is flattened and twisted. The mouth is lipless and dragged up at one side so that the teeth show there, and the skin of the face and neck is thick, grey, seamed and stretched as if it had been taken off and put back badly. His neck is as wide as his head, his forearms veined and too long, his hands big. His expression is blank and attentive, not angry, not in pain. He wears a plain dark, dirty, short-sleeved ward shirt and dark trousers, both dull so that they almost vanish in the dark, and nothing on his feet. No props, no mask, nothing carried. ',
};
const TAIL = ' The only light on it is the torch: harsh, from just below the lens, burning the nearest skin almost white and leaving the eye sockets black, falling off fast into darkness, with a hard shadow thrown behind it. It must look like a frame of bad evidence video that nobody was meant to see: very grainy, high contrast, nearly drained of colour, detail lost in noise, smear and blown highlights, slightly out of focus. No studio polish, no clean digital render look, no stylisation, no bright colour, no red blood, no added text.';
const jobs = subjects.map((s, i) => ({ s, i })).filter(({ s }) => !only || only.includes(s.id)).map(({ s, i }) => ({
  type: 'image', endpoint: 'google/nano-banana-2.1/edit', purpose: `stairwell: ${s.id} met in the corridor`,
  input: { prompt: `${HEAD}${WHO[s.who ?? 'HURT']}${s.look ? `What was done to it: ${s.look} ` : ''}${s.stance}${TAIL}`, image_urls: [`@file:${FRAME}`], resolution: '2K', aspect_ratio: '16:9', output_format: 'png', num_images: 2, seed: 500 + i, thinking_level: 'high' },
  out: `${root}/concepts/${list}/${s.id}`,
}));
mkdirSync(`${root}/concepts/jobs`, { recursive: true });
writeFileSync(`${root}/concepts/jobs/${list}.json`, JSON.stringify(jobs, null, 1));
console.log('wrote', jobs.length, 'jobs');
