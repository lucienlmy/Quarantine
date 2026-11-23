// Writes the picture jobs for the subjects (the people of the building) from concepts/subjects.json: two clean
// front views of each, to choose between and, for the ones chosen, to make a model from.
//   node tools/subject-jobs.mjs [id,id ...]      writes concepts/jobs/subjects.json (every subject, or those named)
// Then: node ../seeds/night/kit/tools/gen.mjs concepts/jobs/subjects.json --agent stairwell --game stairwell
// Pictures land in concepts/subjects/<id>/.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..').replaceAll('\\', '/');
const subjects = JSON.parse(readFileSync(`${root}/concepts/subjects.json`, 'utf8'));
const only = process.argv[2]?.split(',');
const POSE = {
  a: 'standing upright in an A-pose: arms straight and angled down about 40 degrees away from the body, palms facing the thighs, fingers slightly apart, legs straight and a shoulder width apart, feet pointing forward. ',
  bound: 'standing upright, legs straight and a shoulder width apart, feet pointing forward. ',
};
const HEAD = 'Full-body character reference for a 3D model in a realistic horror game, straight front view, facing the camera, ';
const WHO = 'One of the subjects of a sleep experiment that never ended, kept awake for years in a closed ward: a gaunt, wasted body, waxy grey-white skin with dark veins showing through, deep bruise-dark hollows round the eyes, cracked lips. Fully human anatomy and natural proportions, about 7.5 heads tall. ';
const TAIL = ' Photorealistic, like a practical-effects character in a modern horror film photographed for a costume reference sheet: real worn cloth with visible weave, seams and stains, real skin. Muted cold colours, nothing bright. Soft flat even studio lighting with no strong shadows, the whole figure in frame from head to toe with margin above the head and below the feet, centred, one figure only, plain flat light-grey background, no ground shadow, no text, no numbers, no logo, no border.';
const jobs = subjects.map((s, i) => ({ s, i })).filter(({ s }) => !only || only.includes(s.id)).map(({ s, i }) => ({
  type: 'image', endpoint: 'google/nano-banana-2.1', purpose: `stairwell: concept of ${s.id}`,
  input: { prompt: HEAD + POSE[s.pose] + WHO + s.look + TAIL, resolution: '2K', aspect_ratio: '3:4', output_format: 'png', num_images: 2, seed: 300 + i, thinking_level: 'high' },
  out: `${root}/concepts/subjects/${s.id}`,
}));
mkdirSync(`${root}/concepts/jobs`, { recursive: true });
writeFileSync(`${root}/concepts/jobs/subjects.json`, JSON.stringify(jobs, null, 1));
console.log('wrote', jobs.length, 'jobs');
