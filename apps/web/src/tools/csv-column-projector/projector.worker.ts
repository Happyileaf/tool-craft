import { projectCsvColumns, type CsvProjectionOptions, type CsvProjectionResult } from './utils/csv'

export interface ProjectionRequest {
  text: string
  options: CsvProjectionOptions
}

export type ProjectionPreview = Omit<CsvProjectionResult, 'rows'>

export type ProjectionResponse =
  { ok: true; result: ProjectionPreview } | { ok: false; error: string }

const workerScope = self as unknown as {
  onmessage: ((event: MessageEvent<ProjectionRequest>) => void) | null
  postMessage: (message: ProjectionResponse) => void
}

workerScope.onmessage = (event: MessageEvent<ProjectionRequest>) => {
  try {
    const result = projectCsvColumns(event.data.text, event.data.options)
    const { rows: _rows, ...preview } = result
    workerScope.postMessage({ ok: true, result: preview })
  } catch (error) {
    workerScope.postMessage({
      ok: false,
      error: error instanceof Error ? error.message : 'CSV 列投影失败',
    })
  }
}
