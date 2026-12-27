// Restore Git history only. No file checkout, commit or push.
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const { execFileSync } = require('node:child_process')
const readline = require('node:readline/promises')
const git = (cwd, args) =>
  execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    stdio: ['inherit', 'pipe', 'inherit'],
  })
async function run() {
  if (fs.existsSync('.git')) {
    console.log('Already a Git project. Verify the remote with git remote -v.')
    return
  }
  const input = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  })
  const url = (
    await input.question(
      'Paste the HTTPS repository URL from Raunak’s GitHub Code button: ',
    )
  ).trim()
  input.close()
  if (
    !/^https:\/\/github\.com\/raunak+\/nimbuslab-raunak(?:\.git)?\/?$/i.test(
      url,
    )
  )
    throw Error(
      'Expected Raunak’s nimbuslab-raunak GitHub repository URL. Check the owner and name.',
    )
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'raunak-history-'))
  try {
    git(tmp, ['clone', '--no-checkout', '--branch', 'main', url, 'repo'])
    const copy = path.join(tmp, 'repo')
    git(copy, ['reset', '--mixed', 'HEAD'])
    if (fs.existsSync('.git'))
      throw Error('A local Git repository already exists.')
    fs.cpSync(path.join(copy, '.git'), '.git', {
      recursive: true,
      force: false,
      errorOnExist: true,
    })
    console.log(
      'Connected to',
      git('.', ['remote', 'get-url', 'origin']).trim(),
    )
    console.log(git('.', ['status', '--short']))
    console.log('Review these local changes. Nothing has been pushed.')
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
}
run().catch((err) => {
  console.error(err.message)
  process.exitCode = 1
})
