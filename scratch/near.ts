import { readFileSync } from 'fs'
const metro = JSON.parse(readFileSync('/work/city/public/data/metro.json', 'utf8'))
const target = { x: 29, z: 13 }
const phone = { x: 43, z: -21 }
for (const line of metro.lines) {
  const near = line.stations.map((s: any) => ({
    id: s.id, name: s.name, x: s.x, z: s.z,
    d: Math.hypot(s.x - target.x, s.z - target.z),
    dp: Math.hypot(s.x - phone.x, s.z - phone.z),
  })).sort((a: any, b: any) => a.d - b.d).slice(0, 4)
  console.log(line.id, JSON.stringify(near, null, 1))
}
