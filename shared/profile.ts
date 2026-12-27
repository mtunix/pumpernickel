// Which of a person's profile versions counts on a date (docs/reference/body-and-energy.md, "Profile & targets"): the
// one rule for the server's numbers and the profile page.

/**
 * The version in force on date among versions (oldest first): the latest that starts then or before, else the first
 * one, which counts for the days before it too; undefined without versions.
 */
export function versionOn<Version extends { validFrom: string }>(versions: readonly Version[], date: string): Version | undefined {
  return versions.findLast((version) => version.validFrom <= date) ?? versions[0]
}
