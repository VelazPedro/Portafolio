import type { GraphFilters } from '@/lib/graphUtils'
import { defaultFilters } from '@/lib/graphUtils'

export interface FilterOptions {
  languages: string[]
  domains: string[]
  years: number[]
  statuses: string[]
}

interface Props {
  id?: string
  filters: GraphFilters
  onChange: (filters: GraphFilters) => void
  options: FilterOptions
  activeCount: number
  className?: string
}

const fieldClass =
  'min-h-[40px] w-full rounded border border-white/15 bg-bg px-2 py-1 text-xs text-gray-200 hover:border-white/30 focus-visible:border-accent sm:w-auto md:min-h-0'

export function FilterBar({ id, filters, onChange, options, activeCount, className = '' }: Props) {
  const update = (patch: Partial<GraphFilters>) => onChange({ ...filters, ...patch })

  return (
    <div
      id={id}
      role="group"
      aria-label="Filtros"
      className={`grid grid-cols-2 items-center gap-2 font-mono text-xs sm:flex sm:flex-wrap ${className}`}
    >
      <input
        type="search"
        placeholder="buscar proyecto…"
        aria-label="Buscar proyecto"
        value={filters.search}
        onChange={(e) => update({ search: e.target.value })}
        className={`${fieldClass} col-span-2 placeholder:text-gray-400 sm:w-44`}
      />

      <select
        aria-label="Filtrar por lenguaje"
        value={filters.language ?? ''}
        onChange={(e) => update({ language: e.target.value || null })}
        className={fieldClass}
      >
        <option value="">lenguaje: todos</option>
        {options.languages.map((lang) => (
          <option key={lang} value={lang}>
            {lang}
          </option>
        ))}
      </select>

      <select
        aria-label="Filtrar por dominio"
        value={filters.domain ?? ''}
        onChange={(e) => update({ domain: e.target.value || null })}
        className={fieldClass}
      >
        <option value="">dominio: todos</option>
        {options.domains.map((domain) => (
          <option key={domain} value={domain}>
            {domain}
          </option>
        ))}
      </select>

      <select
        aria-label="Filtrar por año"
        value={filters.year ?? ''}
        onChange={(e) => update({ year: e.target.value ? Number(e.target.value) : null })}
        className={fieldClass}
      >
        <option value="">año: todos</option>
        {options.years.map((year) => (
          <option key={year} value={year}>
            {year}
          </option>
        ))}
      </select>

      <select
        aria-label="Filtrar por estado"
        value={filters.status ?? ''}
        onChange={(e) => update({ status: e.target.value || null })}
        className={fieldClass}
      >
        <option value="">estado: todos</option>
        {options.statuses.map((status) => (
          <option key={status} value={status}>
            {status}
          </option>
        ))}
      </select>

      <label className="flex min-h-[40px] cursor-pointer items-center gap-2 text-gray-200 md:min-h-0">
        <input
          type="checkbox"
          checked={filters.onlyActive}
          onChange={(e) => update({ onlyActive: e.target.checked })}
          className="h-4 w-4 accent-teal-300"
        />
        solo activos
      </label>

      <button
        type="button"
        onClick={() => onChange(defaultFilters)}
        className="min-h-[40px] rounded border border-white/15 px-2 py-1 text-gray-200 hover:border-accent hover:text-accent md:min-h-0"
      >
        reset{activeCount > 0 ? ` (${activeCount})` : ''}
      </button>
    </div>
  )
}
