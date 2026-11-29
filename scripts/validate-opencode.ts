import { readFileSync } from 'node:fs'

const schema = JSON.parse(readFileSync(new URL('../opencode.schema.json', import.meta.url), 'utf8'))

function validate(value: unknown, path: string): string[] {
  const errors: string[] = []
  const type = schema.properties?.[path.split('.')[0]]?.type
  if (type === 'object' && value !== null && typeof value === 'object' && !Array.isArray(value)) {
    const required = schema.required ?? []
    for (const key of required) {
      if (!(key in (value as Record<string, unknown>))) {
        errors.push(`${path}: missing required property '${key}'`)
      }
    }
    const props = schema.properties ?? {}
    for (const [key, propSchema] of Object.entries(props)) {
      const propValue = (value as Record<string, unknown>)[key]
      if (propValue !== undefined) {
        errors.push(...validate(propValue, `${path}.${key}`))
      }
    }
    if (propSchema.additionalProperties === false) {
      const knownKeys = Object.keys(props)
      for (const key of Object.keys(value as Record<string, unknown>)) {
        if (!knownKeys.includes(key)) {
          errors.push(`${path}: unknown property '${key}'`)
        }
      }
    }
    const additional = propSchema.additionalProperties
    if (additional && typeof additional === 'object' && !('$schema' in additional)) {
      for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
        if (!Object.keys(props).includes(key)) {
          errors.push(...validate(val, `${path}.${key}`))
        }
      }
    }
  } else if (type === 'string' && typeof value !== 'string') {
    errors.push(`${path}: expected string, got ${typeof value}`)
  }
  return errors
}

function main() {
  let exitCode = 0
  const config = JSON.parse(readFileSync('opencode.json', 'utf8'))
  const errors = validate(config, 'opencode.json')
  if (errors.length > 0) {
    exitCode = 1
    for (const error of errors) {
      console.error(`opencode.json: ${error}`)
    }
  } else {
    console.log('opencode.json: valid')
  }
  process.exit(exitCode)
}

main()
