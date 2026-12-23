// Preloaded into a throwaway instance's server (node --import, dev-instance.ts), so that it ends with the script that
// started it, however that script ends, kill -9 too. The server's stdin is a pipe from that script, and the system
// closes a pipe once the last process holding its other end is gone. Then the server stops as for docker stop
// (SIGTERM: requests under way finish, the database is closed); one that takes no notice of SIGTERM ends 10 s later.
// (Rather than a watchdog on process.ppid: that notices only by polling, and a subreaper makes the new parent any
// process. The pipe's end is the system's own word that the script is gone.)
let stopping = false
const stop = () => {
  if (stopping) return
  stopping = true
  process.kill(process.pid, 'SIGTERM')
  setTimeout(() => process.exit(1), 10_000).unref()
}
process.stdin.once('end', stop)
process.stdin.once('close', stop)
process.stdin.once('error', stop)
process.stdin.resume()
process.stdin.unref() // the server's own work keeps it running, not this
