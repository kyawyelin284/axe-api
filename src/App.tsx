import { useEffect, useMemo, useRef, useState } from 'react'
import './App.css'

type SchemaObject = {
  type?: string
  properties?: Record<string, SchemaObject>
  items?: SchemaObject
  required?: string[]
  description?: string
}

type ParameterObject = {
  name: string
  in: string
  required?: boolean
  schema?: SchemaObject
  description?: string
}

type RequestBodyObject = {
  content?: Record<string, { schema?: SchemaObject }>
}

type OperationObject = {
  parameters?: ParameterObject[]
  requestBody?: RequestBodyObject
}

type PathItemObject = {
  parameters?: ParameterObject[]
  [method: string]: unknown
}

type EndpointInfo = {
  path: string
  method: string
  parameters: ParameterObject[]
  requestBodySchema: SchemaObject | null
}

type ResponseState = {
  status: number | null
  statusText: string | null
  headers: Record<string, string>
  body: string | null
  isJson: boolean
  error: string | null
}

function App() {
  const [endpoints, setEndpoints] = useState<EndpointInfo[]>([])
  const [fileName, setFileName] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [selectedEndpoint, setSelectedEndpoint] =
    useState<EndpointInfo | null>(null)
  const [paramValues, setParamValues] = useState<Record<string, string>>({})
  const [requestBodyText, setRequestBodyText] = useState<string>('')
  const [response, setResponse] = useState<ResponseState>({
    status: null,
    statusText: null,
    headers: {},
    body: null,
    isJson: false,
    error: null,
  })
  const [sidebarWidth, setSidebarWidth] = useState(280)
  const [isResizing, setIsResizing] = useState(false)
  const panelContainerRef = useRef<HTMLDivElement | null>(null)

  const getMethodBadgeClasses = (method: string) => {
    const base =
      'rounded-md border px-2 py-1 text-xs font-semibold uppercase'
    const styles: Record<string, string> = {
      GET: 'border-emerald-500/40 bg-emerald-500/20 text-emerald-200',
      POST: 'border-sky-500/40 bg-sky-500/20 text-sky-200',
      PUT: 'border-amber-500/40 bg-amber-500/20 text-amber-200',
      PATCH: 'border-violet-500/40 bg-violet-500/20 text-violet-200',
      DELETE: 'border-rose-500/40 bg-rose-500/20 text-rose-200',
      OPTIONS: 'border-slate-500/40 bg-slate-500/20 text-slate-200',
      HEAD: 'border-teal-500/40 bg-teal-500/20 text-teal-200',
      TRACE: 'border-orange-500/40 bg-orange-500/20 text-orange-200',
    }

    return `${base} ${styles[method] ?? 'border-slate-600/40 bg-slate-500/10 text-slate-200'}`
  }

  const buildJsonTemplate = (schema: SchemaObject | null): unknown => {
    if (!schema) return null
    if (schema.type === 'object' && schema.properties) {
      const obj: Record<string, unknown> = {}
      for (const [key, value] of Object.entries(schema.properties)) {
        obj[key] = buildJsonTemplate(value)
      }
      return obj
    }
    if (schema.type === 'array') {
      return [buildJsonTemplate(schema.items ?? null)]
    }
    return schema.type ?? 'value'
  }

  const parseOpenApi = (doc: unknown): EndpointInfo[] => {
    if (!doc || typeof doc !== 'object') {
      throw new Error('Invalid OpenAPI document.')
    }

    const paths = (doc as { paths?: Record<string, PathItemObject> }).paths
    if (!paths || typeof paths !== 'object') {
      throw new Error('Missing or invalid "paths" in OpenAPI document.')
    }

    const results: EndpointInfo[] = []
    const methods = new Set([
      'get',
      'post',
      'put',
      'patch',
      'delete',
      'options',
      'head',
      'trace',
    ])

    for (const [path, pathItem] of Object.entries(paths)) {
      const pathLevelParams = Array.isArray(pathItem.parameters)
        ? pathItem.parameters
        : []

      for (const [method, value] of Object.entries(pathItem)) {
        if (!methods.has(method)) continue
        if (!value || typeof value !== 'object') continue

        const operation = value as OperationObject
        const opParams = Array.isArray(operation.parameters)
          ? operation.parameters
          : []
        const parameters = [...pathLevelParams, ...opParams]

        const requestBody = operation.requestBody
        const content = requestBody?.content ?? {}
        const schema =
          content['application/json']?.schema ??
          Object.values(content)[0]?.schema ??
          null

        results.push({
          path,
          method: method.toUpperCase(),
          parameters,
          requestBodySchema: schema ?? null,
        })
      }
    }

    return results
  }

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return

    setError(null)
    setFileName(file.name)

    const reader = new FileReader()
    reader.onload = () => {
      try {
        const text = String(reader.result ?? '')
        const json = JSON.parse(text)
        const parsed = parseOpenApi(json)
        setEndpoints(parsed)
        setSelectedEndpoint(parsed[0] ?? null)
      } catch (err) {
        setEndpoints([])
        setSelectedEndpoint(null)
        setError(err instanceof Error ? err.message : 'Failed to parse file.')
      }
    }
    reader.onerror = () => {
      setEndpoints([])
      setSelectedEndpoint(null)
      setError('Failed to read file.')
    }
    reader.readAsText(file)
  }

  const groupedParams = useMemo(() => {
    const params = selectedEndpoint?.parameters ?? []
    return {
      query: params.filter((param) => param.in === 'query'),
      path: params.filter((param) => param.in === 'path'),
      header: params.filter((param) => param.in === 'header'),
    }
  }, [selectedEndpoint])

  useEffect(() => {
    if (!selectedEndpoint) {
      setParamValues({})
      setRequestBodyText('')
      setResponse({
        status: null,
        statusText: null,
        headers: {},
        body: null,
        isJson: false,
        error: null,
      })
      return
    }

    const nextValues: Record<string, string> = {}
    for (const param of selectedEndpoint.parameters) {
      nextValues[`${param.in}.${param.name}`] = ''
    }
    setParamValues(nextValues)

    const template = buildJsonTemplate(selectedEndpoint.requestBodySchema)
    setRequestBodyText(
      template ? JSON.stringify(template, null, 2) : '',
    )
    setResponse({
      status: null,
      statusText: null,
      headers: {},
      body: null,
      isJson: false,
      error: null,
    })
  }, [selectedEndpoint])

  useEffect(() => {
    if (!isResizing) return

    const handleMouseMove = (event: MouseEvent) => {
      if (!panelContainerRef.current) return
      const rect = panelContainerRef.current.getBoundingClientRect()
      const minWidth = 220
      const maxWidth = Math.max(minWidth, rect.width - 360)
      const nextWidth = Math.min(
        Math.max(event.clientX - rect.left, minWidth),
        maxWidth,
      )
      setSidebarWidth(nextWidth)
    }

    const handleMouseUp = () => {
      setIsResizing(false)
    }

    window.addEventListener('mousemove', handleMouseMove)
    window.addEventListener('mouseup', handleMouseUp)

    return () => {
      window.removeEventListener('mousemove', handleMouseMove)
      window.removeEventListener('mouseup', handleMouseUp)
    }
  }, [isResizing])

  const handleParamChange = (key: string, value: string) => {
    setParamValues((prev) => ({ ...prev, [key]: value }))
  }

  const buildUrl = (endpoint: EndpointInfo) => {
    let path = endpoint.path
    const queryParams = new URLSearchParams()

    for (const param of endpoint.parameters) {
      const key = `${param.in}.${param.name}`
      const value = paramValues[key]
      if (!value) continue

      if (param.in === 'path') {
        path = path.replaceAll(`{${param.name}}`, encodeURIComponent(value))
      } else if (param.in === 'query') {
        queryParams.append(param.name, value)
      }
    }

    const queryString = queryParams.toString()
    return queryString ? `${path}?${queryString}` : path
  }

  const buildHeaders = (endpoint: EndpointInfo) => {
    const headers = new Headers()
    for (const param of endpoint.parameters) {
      if (param.in !== 'header') continue
      const key = `${param.in}.${param.name}`
      const value = paramValues[key]
      if (value) {
        headers.set(param.name, value)
      }
    }
    if (requestBodyText.trim().length > 0) {
      if (!headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json')
      }
    }
    return headers
  }

  const handleSendRequest = async () => {
    if (!selectedEndpoint) return
    setResponse({
      status: null,
      statusText: null,
      headers: {},
      body: null,
      isJson: false,
      error: null,
    })

    const url = buildUrl(selectedEndpoint)
    const headers = buildHeaders(selectedEndpoint)

    let body: string | undefined
    if (requestBodyText.trim().length > 0) {
      body = requestBodyText
      try {
        body = JSON.stringify(JSON.parse(requestBodyText))
      } catch {
        body = requestBodyText
      }
    }

    try {
      const response = await fetch(url, {
        method: selectedEndpoint.method,
        headers,
        body:
          selectedEndpoint.method === 'GET' ||
          selectedEndpoint.method === 'HEAD'
            ? undefined
            : body,
      })

      const responseText = await response.text()
      let formattedBody = responseText
      let isJson = false
      try {
        const json = JSON.parse(responseText)
        formattedBody = JSON.stringify(json, null, 2)
        isJson = true
      } catch {
        isJson = false
      }

      const headersRecord: Record<string, string> = {}
      response.headers.forEach((value, key) => {
        headersRecord[key] = value
      })

      setResponse({
        status: response.status,
        statusText: response.statusText,
        headers: headersRecord,
        body: formattedBody,
        isJson,
        error: null,
      })
    } catch (err) {
      setResponse({
        status: null,
        statusText: null,
        headers: {},
        body: null,
        isJson: false,
        error: err instanceof Error ? err.message : 'Request failed.',
      })
    }
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <div className="mx-auto flex min-h-screen max-w-6xl flex-col gap-6 px-6 py-10">
        <header className="space-y-2">
          <p className="text-sm font-semibold uppercase tracking-[0.2em] text-slate-400">
            Axe-Api
          </p>
          <h1 className="text-3xl font-semibold">OpenAPI Parser</h1>
          <p className="text-slate-300">
            Upload a Swagger/OpenAPI JSON file to extract endpoints, methods,
            parameters, and request body schemas.
          </p>
        </header>

        <section className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900/60 p-6 shadow-lg">
          <label className="flex flex-col gap-2 text-sm font-medium text-slate-200">
            OpenAPI JSON file
            <input
              type="file"
              accept="application/json,.json"
              onChange={handleFileChange}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 file:mr-4 file:rounded-md file:border-0 file:bg-indigo-500 file:px-3 file:py-2 file:text-sm file:font-semibold file:text-white hover:file:bg-indigo-400"
            />
          </label>
          {fileName && (
            <p className="text-xs text-slate-400">
              Loaded: <span className="font-semibold">{fileName}</span>
            </p>
          )}
          {error && (
            <p className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-200">
              {error}
            </p>
          )}
        </section>

        <section
          ref={panelContainerRef}
          className="flex min-h-[560px] w-full flex-row gap-0 overflow-x-auto"
        >
          <aside
            style={{ width: sidebarWidth }}
            className="flex-none space-y-3 rounded-2xl rounded-r-none border border-slate-800 bg-slate-900/60 p-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-300">
                Endpoints
              </h2>
              <span className="rounded-full bg-slate-800 px-2 py-1 text-xs font-semibold text-slate-200">
                {endpoints.length}
              </span>
            </div>
            <div className="space-y-2">
              {endpoints.length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-700 px-3 py-4 text-xs text-slate-400">
                  Upload a valid OpenAPI JSON file.
                </p>
              ) : (
                endpoints.map((endpoint, index) => {
                  const isSelected =
                    selectedEndpoint?.path === endpoint.path &&
                    selectedEndpoint?.method === endpoint.method

                  return (
                    <button
                      key={`${endpoint.method}-${endpoint.path}-${index}`}
                      type="button"
                      onClick={() => setSelectedEndpoint(endpoint)}
                      className={`flex w-full flex-col items-start gap-2 rounded-lg border px-3 py-2 text-left text-sm transition ${
                        isSelected
                          ? 'border-indigo-400 bg-indigo-500/15 text-indigo-50 shadow-[0_0_0_1px_rgba(99,102,241,0.2)]'
                          : 'border-transparent bg-slate-900/40 text-slate-200 hover:border-slate-700 hover:bg-slate-800/60'
                      }`}
                    >
                      <span className={getMethodBadgeClasses(endpoint.method)}>
                        {endpoint.method}
                      </span>
                      <span className="font-medium">{endpoint.path}</span>
                    </button>
                  )
                })
              )}
            </div>
          </aside>

          <div
            role="separator"
            aria-orientation="vertical"
            onMouseDown={() => setIsResizing(true)}
            className={`mx-3 w-1 cursor-col-resize rounded-full bg-slate-800 transition hover:bg-indigo-400/70 ${
              isResizing ? 'bg-indigo-400/70' : ''
            }`}
          />

          <main className="min-w-[320px] flex-1 rounded-2xl rounded-l-none border border-slate-800 bg-slate-900/60 p-6">
            {!selectedEndpoint ? (
              <div className="rounded-xl border border-dashed border-slate-700 px-4 py-6 text-sm text-slate-400">
                Select an endpoint to see details.
              </div>
            ) : (
              <div className="space-y-6">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-3">
                    <span
                      className={getMethodBadgeClasses(selectedEndpoint.method)}
                    >
                      {selectedEndpoint.method}
                    </span>
                    <span className="text-lg font-semibold">
                      {selectedEndpoint.path}
                    </span>
                  </div>
                </div>

                <form className="space-y-6">
                  <div className="space-y-4">
                    <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-300">
                      Query Parameters
                    </h3>
                    {groupedParams.query.length === 0 ? (
                      <p className="text-sm text-slate-400">None</p>
                    ) : (
                      <div className="grid gap-3 md:grid-cols-2">
                        {groupedParams.query.map((param, index) => {
                          const key = `query.${param.name}`
                          return (
                            <label
                              key={`${key}-${index}`}
                              className="space-y-1 text-sm"
                            >
                              <span className="flex items-center gap-2 text-slate-200">
                                {param.name}
                                {param.required && (
                                  <span className="text-xs font-semibold text-rose-300">
                                    required
                                  </span>
                                )}
                              </span>
                              <input
                                type="text"
                                value={paramValues[key] ?? ''}
                                onChange={(event) =>
                                  handleParamChange(key, event.target.value)
                                }
                                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
                              />
                            </label>
                          )
                        })}
                      </div>
                    )}
                  </div>

                  <div className="space-y-4">
                    <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-300">
                      Path Parameters
                    </h3>
                    {groupedParams.path.length === 0 ? (
                      <p className="text-sm text-slate-400">None</p>
                    ) : (
                      <div className="grid gap-3 md:grid-cols-2">
                        {groupedParams.path.map((param, index) => {
                          const key = `path.${param.name}`
                          return (
                            <label
                              key={`${key}-${index}`}
                              className="space-y-1 text-sm"
                            >
                              <span className="flex items-center gap-2 text-slate-200">
                                {param.name}
                                {param.required && (
                                  <span className="text-xs font-semibold text-rose-300">
                                    required
                                  </span>
                                )}
                              </span>
                              <input
                                type="text"
                                value={paramValues[key] ?? ''}
                                onChange={(event) =>
                                  handleParamChange(key, event.target.value)
                                }
                                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
                              />
                            </label>
                          )
                        })}
                      </div>
                    )}
                  </div>

                  <div className="space-y-4">
                    <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-300">
                      Header Parameters
                    </h3>
                    {groupedParams.header.length === 0 ? (
                      <p className="text-sm text-slate-400">None</p>
                    ) : (
                      <div className="grid gap-3 md:grid-cols-2">
                        {groupedParams.header.map((param, index) => {
                          const key = `header.${param.name}`
                          return (
                            <label
                              key={`${key}-${index}`}
                              className="space-y-1 text-sm"
                            >
                              <span className="flex items-center gap-2 text-slate-200">
                                {param.name}
                                {param.required && (
                                  <span className="text-xs font-semibold text-rose-300">
                                    required
                                  </span>
                                )}
                              </span>
                              <input
                                type="text"
                                value={paramValues[key] ?? ''}
                                onChange={(event) =>
                                  handleParamChange(key, event.target.value)
                                }
                                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
                              />
                            </label>
                          )
                        })}
                      </div>
                    )}
                  </div>

                  <div className="space-y-3">
                    <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-300">
                      Request Body
                    </h3>
                    {selectedEndpoint.requestBodySchema ? (
                      <textarea
                        value={requestBodyText}
                        onChange={(event) =>
                          setRequestBodyText(event.target.value)
                        }
                        rows={10}
                        className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100"
                      />
                    ) : (
                      <p className="text-sm text-slate-400">None</p>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={handleSendRequest}
                    className="w-full rounded-lg bg-indigo-500 px-4 py-2 text-sm font-semibold text-white transition hover:bg-indigo-400"
                  >
                    Send Request
                  </button>
                </form>

                <div className="space-y-4 border-t border-slate-800 pt-6 lg:resize-y lg:overflow-auto">
                  <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-300">
                    Response
                  </h3>
                  {response.error ? (
                    <p className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-200">
                      {response.error}
                    </p>
                  ) : response.status === null ? (
                    <p className="text-sm text-slate-400">
                      No response yet. Send a request to see results.
                    </p>
                  ) : (
                    <div className="space-y-4 text-sm text-slate-200">
                      <div className="flex flex-wrap items-center gap-3">
                        <span className="rounded-md bg-emerald-500/20 px-2 py-1 text-xs font-semibold text-emerald-200">
                          Status {response.status}
                        </span>
                        <span className="text-slate-300">
                          {response.statusText}
                        </span>
                      </div>

                      <div className="space-y-2">
                        <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                          Headers
                        </p>
                        {Object.keys(response.headers).length === 0 ? (
                          <p className="text-xs text-slate-400">None</p>
                        ) : (
                          <div className="grid gap-2 md:grid-cols-2">
                            {Object.entries(response.headers).map(
                              ([key, value]) => (
                                <div
                                  key={key}
                                  className="rounded-lg border border-slate-800 bg-slate-950/40 px-3 py-2 text-xs"
                                >
                                  <span className="font-semibold text-slate-100">
                                    {key}
                                  </span>
                                  <span className="ml-2 text-slate-300">
                                    {value}
                                  </span>
                                </div>
                              ),
                            )}
                          </div>
                        )}
                      </div>

                      <div className="space-y-2">
                        {response.body ? (
                          response.isJson ? (
                            <details className="rounded-lg border border-slate-800 bg-slate-950/60 p-4 text-xs text-slate-200" open>
                              <summary className="cursor-pointer select-none text-xs font-semibold uppercase tracking-wide text-slate-300">
                                JSON Body
                              </summary>
                              <pre className="mt-3 overflow-auto text-xs text-slate-200">
                                {response.body}
                              </pre>
                            </details>
                          ) : (
                            <>
                              <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                                Body
                              </p>
                              <pre className="overflow-auto rounded-lg border border-slate-800 bg-slate-950/60 p-4 text-xs text-slate-200">
                                {response.body}
                              </pre>
                            </>
                          )
                        ) : (
                          <p className="text-xs text-slate-400">No body</p>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </main>
        </section>
      </div>
    </div>
  )
}

export default App
