// Runs once before the tests: builds a MissionFlow image with this plugin in
// it. Docker keeps the slow layers, so only the first run takes minutes.
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { PLUGIN_FOLDER, TEST_IMAGE } from './plugin.ts'

/** The MissionFlow to test with. */
const MF_IMAGE = process.env.MF_IMAGE ?? 'clutchlabsapp/mission-flow:latest'

/** The version and commit an image was built from, which it prints:
 *  2026.12.21 (abc1234). */
function versionOf(image: string): { number: string; commit: string } {
  const said = execFileSync('docker', ['run', '--rm', image, 'version'], { encoding: 'utf8' })
  const found = /(\d{4}\.\d{2}\.\d{2}\S*) \(([0-9a-f]{7,40})\)\s*$/.exec(said)
  if (!found) throw new Error(`${image} doesn't say which version and commit it was built from, so its test tool can't be found. Set MF_VERSION and MF_COMMIT, such as 2026.12.30 and a commit of github.com/clutchlabsapp/mission-flow.`)
  return { number: found[1], commit: found[2] }
}

export default function buildImage() {
  const said = process.env.MF_COMMIT && process.env.MF_VERSION ? undefined : versionOf(MF_IMAGE)
  const commit = process.env.MF_COMMIT ?? said!.commit
  // The test tool says it's this version too, so it installs the plugin only
  // if the image itself would.
  const number = process.env.MF_VERSION ?? said!.number
  console.log(`Testing with ${MF_IMAGE} (${number}, ${commit}). The first run downloads and builds what it needs, which takes a few minutes.`)
  execFileSync('docker', [
    'build', '--quiet', '--tag', TEST_IMAGE,
    '--build-arg', `MF_IMAGE=${MF_IMAGE}`, '--build-arg', `MF_COMMIT=${commit}`, '--build-arg', `MF_VERSION=${number}`,
    '--file', join(import.meta.dirname, 'Dockerfile'), PLUGIN_FOLDER,
  ], { stdio: ['ignore', 'ignore', 'inherit'] })
}
