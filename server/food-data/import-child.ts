// One food import for the server: import-runner.ts forks this with the job as JSON in argv[2] (ImportJob) and its
// own heap limit. Progress and the result go back as messages (ChildMessage); log lines go to the server's output.
import { foodCountry } from './countries.ts'
import { importFoods } from './import.ts'
import type { ChildMessage, ImportJob } from './import-runner.ts'
import { offDownloadUrl } from './off-export.ts'

// The server is gone (stopped, crashed): stop too, rather than run on with nobody to swap the result in.
process.on('disconnect', () => process.exit(1))

const send = (message: ChildMessage) =>
  new Promise<void>((resolve) => {
    if (process.send)
      process.send(message, () => resolve()) // also called when the channel is closed
    else resolve() // run by hand, without the server
  })

const job = JSON.parse(process.argv[2] ?? '{}') as ImportJob
const peakMb = () => Math.round(process.resourceUsage().maxRSS / 1024) // maxRSS is in KB

try {
  const counts = await importFoods({
    off: offDownloadUrl,
    ...job.options, // sources and row minimums (tests); else the downloads
    out: job.out,
    country: foodCountry(job.country),
    log: (message) => console.log(`food import: ${message}`),
    progress: (progress) => void send({ type: 'progress', progress }),
  })
  await send({ type: 'done', counts, maxRssMb: peakMb() })
  process.exit(0)
} catch (error) {
  await send({ type: 'failed', error: (error as Error).message })
  process.exit(1)
}
