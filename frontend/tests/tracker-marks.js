// Rapot'un yalıtılmış yerel /scanner test sayfasında, seçili kapsama geçtikten
// sonra tarayıcı konsolunda çalıştırın. Tek örnektir. Kapsamı bu sırada değiştirmeyin.
// Dönen JSONL metnini saklayın. Ağ, çerez ve depolama erişimi yoktur.
globalThis.rapotOlc = async function (market, mode, phase, cohort, timeoutMs = 120000) {
  const start = performance.now()
  const prefix = "rapot.rsi."
  const mark = name => performance.getEntriesByName(prefix + name, "mark").at(-1)
  const scope = mark("scope")
  if (!scope) throw new Error("Ölçüm için Takipçi kapsamının açılmasını bekleyin.")
  const points = ["first-response", "first-rows", "first-price", "first-numeric-rsi",
                  "first-live-rsi", "first-usable-table"]
  while (!mark("first-usable-table") && performance.now() - start < timeoutMs) {
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  if (scope.startTime !== mark("scope")?.startTime) throw new Error("Kapsam değişti.")
  const samples = []
  function record(metric, value) {
    samples.push(JSON.stringify({ market, mode, phase, cohort, metric, value }))
  }
  for (const name of points) {
    const entry = mark(name)
    const ms = entry ? entry.startTime - scope.startTime : null
    record(name + "_ms", ms)
    if (name === "first-usable-table" && phase === "navigation") {
      record("navigation_to_usable_ms", entry?.startTime ?? null)
    }
  }
  const coverage = mark("coverage")?.detail
  for (const key of ["total", "numeric", "ready", "retained"]) {
    record(key, coverage?.[key] ?? null)
  }
  return samples.join("\n")
}
