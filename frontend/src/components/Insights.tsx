/** Facts about the repository computed while indexing: no model involved. */
import type { ReactNode } from 'react'
import { Link } from 'react-router'

import { formatNumber, languageLabel } from '../lib/format'
import { fileLink } from '../lib/repoPages'
import type { Insights as InsightsData } from '../lib/types'
import { BarList } from './BarList'
import { PathLabel, SectionTitle } from './ui'

// "At a glance" list ki ek line: label aur uski value (dt/dd).
function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-mist-faint">{label}</dt>
      <dd className="mt-0.5 text-mist">{children}</dd>
    </div>
  )
}

// Indexing ke time nikle repo ke facts dikhata hai: totals, languages, padhna kahan se shuru
// karein, scripts, dependencies, bade folders aur skip hui files. Inme model nahi lagta, isliye yeh
// hamesha sahi aur free hain.
export function Insights({ repoId, insights }: { repoId: number; insights: InsightsData }) {
  const { totals, signals } = insights
  const scripts = insights.manifests.flatMap((manifest) =>
    Object.entries(manifest.scripts).map(([name, command]) => ({ manifest: manifest.path, name, command })),
  )
  const dependencies = [...new Set(insights.manifests.flatMap((manifest) => manifest.dependencies))]
  const skipped = Object.entries(insights.skipped).sort((a, b) => b[1] - a[1])

  return (
    <div className="space-y-9">
      <section>
        <SectionTitle>At a glance</SectionTitle>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-3.5 text-[13px]">
          <Fact label="Files indexed">
            {formatNumber(totals.files_indexed)} of {formatNumber(totals.files_in_repository)}
          </Fact>
          <Fact label="Lines indexed">{formatNumber(totals.lines_indexed)}</Fact>
          <Fact label="Test files">{signals.test_files ? formatNumber(signals.test_files) : 'None found'}</Fact>
          <Fact label="Continuous integration">{signals.ci.length ? signals.ci.join(', ') : 'None found'}</Fact>
          <Fact label="Docker">{signals.docker ? 'Yes' : 'No'}</Fact>
          <Fact label="License file">{signals.license ?? 'None found'}</Fact>
        </dl>
      </section>

      {insights.languages.length > 0 && (
        <section>
          <SectionTitle>Languages</SectionTitle>
          <BarList
            unit="lines"
            items={insights.languages.slice(0, 6).map((language) => ({
              key: language.language,
              label: languageLabel(language.language),
              value: language.lines,
            }))}
          />
        </section>
      )}

      {insights.entry_points.length > 0 && (
        <section>
          <SectionTitle>Where to start reading</SectionTitle>
          <ul className="space-y-2.5 text-[13px]">
            {insights.entry_points.map((entry) => (
              <li key={entry.path}>
                <Link to={fileLink(repoId, entry.path)} className="hover:underline">
                  <PathLabel path={entry.path} />
                </Link>
                <p className="text-mist-faint">{entry.reason}</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      {scripts.length > 0 && (
        <section>
          <SectionTitle>Scripts</SectionTitle>
          <ul className="space-y-2 text-[13px]">
            {scripts.slice(0, 10).map((script) => (
              <li key={`${script.manifest}:${script.name}`}>
                <span className="font-mono text-mist">{script.name}</span>
                <p className="truncate font-mono text-[12px] text-mist-faint" title={script.command}>
                  {script.command}
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}

      {dependencies.length > 0 && (
        <section>
          <SectionTitle aside={`${dependencies.length} total`}>Dependencies</SectionTitle>
          <ul className="flex flex-wrap gap-1.5">
            {dependencies.slice(0, 30).map((name) => (
              <li key={name} className="rounded border border-hairline px-1.5 py-0.5 font-mono text-[12px] text-mist-muted">
                {name}
              </li>
            ))}
          </ul>
        </section>
      )}

      {insights.folders.length > 0 && (
        <section>
          <SectionTitle>Biggest folders</SectionTitle>
          <BarList
            unit="lines"
            items={insights.folders.slice(0, 8).map((folder) => ({
              key: folder.path,
              label: <span className="font-mono">{folder.path}</span>,
              value: folder.lines,
            }))}
          />
        </section>
      )}

      {skipped.length > 0 && (
        <section>
          <SectionTitle>Skipped files</SectionTitle>
          <ul className="space-y-1.5 text-[13px]">
            {skipped.map(([reason, count]) => (
              <li key={reason} className="flex justify-between gap-3">
                <span className="text-mist-muted first-letter:uppercase">{reason}</span>
                <span className="text-mist-faint tabular-nums">{formatNumber(count)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
