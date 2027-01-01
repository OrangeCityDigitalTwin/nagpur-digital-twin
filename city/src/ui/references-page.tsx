/** The references page: disclaimer, every source with its dates and licence, and the facts with their marks. Small and printable, no 3D. */
import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import type { RefDoc } from './lib/references'
import { loadReferences } from './lib/references'
import { feedDateLabel } from '../transit/gtfs'
import './references-page.css'

const REAL = [
  'Building outlines and street, water, park shapes from OpenStreetMap',
  'Metro line and station names and positions from open data',
  'Names and places of landmarks and districts',
  `Departure times and fares from the open GTFS feed of ${feedDateLabel()}`,
  'The facts of this page, each with its source and date',
]
const SIMULATED = [
  'Train positions: calculated from the timetable above, minute by minute',
  'Crowds and passenger loads: simulated',
  'Traffic and people: simulated',
  'Building heights where the data does not say: estimated',
  'Weather, the light of the day and tickets in play money: simulated',
]

function inIndian(n: number): string {
  return n.toLocaleString('en-IN')
}

function FactValue({ value }: { value: string | number }): string {
  return typeof value === 'number' ? inIndian(value) : value
}

export function ReferencesPage() {
  const [doc, setDoc] = useState<RefDoc | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let live = true
    void loadReferences().then((d) => {
      if (!live) return
      if (d) setDoc(d)
      else setFailed(true)
    })
    return () => { live = false }
  }, [])

  const ref = (id: string) => doc?.references.find((r) => r.id === id)

  return (
    <div className="wrap">
      <header className="page">
        <img src="logo.svg" alt="" />
        <div>
          <h1>References and sources</h1>
          <p>Orange City Digital Twin · Nagpur, the Orange City of India</p>
        </div>
      </header>
      <a className="back" href="index.html">← Open the city in 3D</a>

      {failed && <p className="disclaimer"><strong>The sources could not be loaded.</strong> Please reload the page, or open the site again from its address.</p>}

      {doc && (
        <>
          <section>
            <h2>Before anything else</h2>
            <p className="disclaimer"><strong>Disclaimer.</strong> {doc.disclaimer}</p>
          </section>

          <section>
            <h2>What is real, what is simulated or estimated</h2>
            <div className="cols">
              <div>
                <strong>Real</strong>
                <ul>{REAL.map((x) => <li key={x}>{x}</li>)}</ul>
              </div>
              <div>
                <strong>Simulated or estimated</strong>
                <ul>{SIMULATED.map((x) => <li key={x}>{x}</li>)}</ul>
              </div>
            </div>
          </section>

          <section>
            <h2>References</h2>
            <ol className="refs">
              {doc.references.filter((r) => !r.id.startsWith('photo-')).map((r) => (
                <li key={r.id} id={r.id}>
                  <div className="title"><a href={r.url} target="_blank" rel="noreferrer">{r.title}</a></div>
                  <div className="meta">
                    <span>{r.publisher}</span>
                    <span>{r.licence}</span>
                    <span>data {r.dataDate ?? 'undated'}</span>
                    <span>taken {r.accessed}</span>
                  </div>
                  <div>{r.use}</div>
                </li>
              ))}
            </ol>
          </section>

          <section>
            <h2>Photos used as models</h2>
            <p className="meta" style={{ marginBottom: 8 }}>
              Each photograph below guided the shape of one 3D model in the city. The photograph itself is not shown.
            </p>
            <ol className="refs">
              {doc.references.filter((r) => r.id.startsWith('photo-')).map((r) => (
                <li key={r.id} id={r.id}>
                  <div className="title"><a href={r.url} target="_blank" rel="noreferrer">{r.title}</a></div>
                  <div className="meta">
                    <span>by {r.publisher}</span>
                    <span>{r.licence}</span>
                    <span>taken {r.accessed}</span>
                  </div>
                  <div>{r.use}</div>
                </li>
              ))}
            </ol>
          </section>

          <section>
            <h2>Facts and their sources</h2>
            <table className="facts">
              <thead>
                <tr><th>Fact</th><th>Value</th><th>Source</th></tr>
              </thead>
              <tbody>
                {doc.facts.map((f) => {
                  const r = ref(f.ref)
                  return (
                    <tr key={f.id}>
                      <td>{f.label}{f.note ? <div className="meta">{f.note}</div> : null}</td>
                      <td className="num"><FactValue value={f.value} /></td>
                      <td>
                        {r ? (
                          <a className="src-mark" href={`#${r.id}`}>
                            {r.publisher}, as of {f.asOf}
                          </a>
                        ) : 'source unknown'}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </section>

          <footer className="page">
            This page is part of the Orange City Digital Twin, a simulation for information and learning.
            Simulation. Not an official service of Maha Metro or the city.
          </footer>
        </>
      )}
    </div>
  )
}

const root = document.getElementById('root')
if (root) createRoot(root).render(<ReferencesPage />)