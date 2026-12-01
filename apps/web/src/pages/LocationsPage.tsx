import { useState, useMemo } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import {
  Warehouse, Plus, Layers, List, Pencil, Power, ChevronRight, ChevronDown, FolderTree,
} from 'lucide-react'
import { api } from '../lib/api'
import { getApiErrorMessage } from '../lib/format'
import {
  PageHeader, FilterBar, DataTable, StatusBadge, Button, Drawer,
  FormField, SearchableCombobox, ColumnDef, EmptyState, ErrorState, Skeleton, inputBaseClass,
} from '../components/ui'

const HIERARCHY_ORDER: Record<string, number> = {
  FLOOR: 1,
  DEPARTMENT: 2,
  RACK: 3,
  SHELF: 4,
  POSITION: 5,
}

const TYPE_OPTIONS = [
  { value: 'FLOOR', label: 'Floor' },
  { value: 'DEPARTMENT', label: 'Department' },
  { value: 'RACK', label: 'Rack' },
  { value: 'SHELF', label: 'Shelf' },
  { value: 'POSITION', label: 'Position' },
]

export function LocationsPage() {
  const qc = useQueryClient()
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL')
  const [typeFilter, setTypeFilter] = useState('ALL')
  const [viewMode, setViewMode] = useState<'tree' | 'table'>('tree')
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})

  // Add/Edit drawer
  const [showDrawer, setShowDrawer] = useState(false)
  const [editingLoc, setEditingLoc] = useState<any | null>(null)
  const [name, setName] = useState('')
  const [code, setCode] = useState('')
  const [type, setType] = useState('RACK')
  const [parentId, setParentId] = useState('')

  // Bulk generate drawer
  const [showBulkDrawer, setShowBulkDrawer] = useState(false)
  const [bulkParentId, setBulkParentId] = useState('')
  const [bulkType, setBulkType] = useState('RACK')
  const [bulkPrefix, setBulkPrefix] = useState('RCK')
  const [bulkCount, setBulkCount] = useState(5)

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['locations'],
    queryFn: () => api.get('/locations').then((r) => r.data?.data ?? []),
  })

  const { data: treeData, isLoading: treeLoading } = useQuery({
    queryKey: ['locations-tree'],
    queryFn: () => api.get('/locations/tree').then((r) => r.data?.data ?? []),
  })

  const locations: any[] = Array.isArray(data) ? data : []
  const treeNodes: any[] = Array.isArray(treeData) ? treeData : []

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return locations.filter((l) => {
      const isAct = l.isActive !== false && l.is_active !== false
      if (statusFilter === 'ACTIVE' && !isAct) return false
      if (statusFilter === 'INACTIVE' && isAct) return false
      if (typeFilter !== 'ALL' && l.type !== typeFilter) return false
      if (!q) return true
      return (
        String(l.name || '').toLowerCase().includes(q) ||
        String(l.code || '').toLowerCase().includes(q) ||
        String(l.type || '').toLowerCase().includes(q)
      )
    })
  }, [locations, search, statusFilter, typeFilter])

  const validParents = useMemo(() => {
    const cRank = HIERARCHY_ORDER[type] ?? 5
    return locations.filter((l) => {
      if (editingLoc && l.id === editingLoc.id) return false
      const isAct = l.isActive !== false && l.is_active !== false
      if (!isAct) return false
      return (HIERARCHY_ORDER[l.type] ?? 0) < cRank
    })
  }, [locations, type, editingLoc])

  const openCreate = (presetParent?: any) => {
    setEditingLoc(null)
    setName('')
    setCode('')
    const nextType =
      presetParent?.type === 'FLOOR'
        ? 'RACK'
        : presetParent?.type === 'DEPARTMENT'
          ? 'RACK'
          : presetParent?.type === 'RACK'
            ? 'SHELF'
            : presetParent?.type === 'SHELF'
              ? 'POSITION'
              : 'FLOOR'
    setType(presetParent ? nextType : 'RACK')
    setParentId(presetParent?.id || '')
    setShowDrawer(true)
  }

  const openEdit = (loc: any) => {
    setEditingLoc(loc)
    setName(loc.name || '')
    setCode(loc.code || '')
    setType(loc.type || 'RACK')
    setParentId(loc.parentId || loc.parent_id || '')
    setShowDrawer(true)
  }

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['locations'] })
    qc.invalidateQueries({ queryKey: ['locations-tree'] })
  }

  const saveMutation = useMutation({
    mutationFn: () => {
      const payload = {
        name: name.trim(),
        code: code.trim().toUpperCase(),
        type,
        parentId: parentId || null,
      }
      return editingLoc
        ? api.put(`/locations/${editingLoc.id}`, payload)
        : api.post('/locations', payload)
    },
    onSuccess: () => {
      invalidate()
      toast.success(editingLoc ? 'Location updated' : 'Location created')
      setShowDrawer(false)
      setEditingLoc(null)
    },
    onError: (err) => toast.error(getApiErrorMessage(err, 'Failed to save location')),
  })

  const toggleStatusMutation = useMutation({
    mutationFn: (loc: any) => {
      const isAct = loc.isActive !== false && loc.is_active !== false
      return api.post(`/locations/${loc.id}/${isAct ? 'deactivate' : 'activate'}`)
    },
    onSuccess: (_res, loc) => {
      invalidate()
      const wasAct = loc.isActive !== false && loc.is_active !== false
      toast.success(wasAct ? 'Location deactivated' : 'Location activated')
    },
    onError: (err) => toast.error(getApiErrorMessage(err, 'Cannot update location status')),
  })

  const bulkMutation = useMutation({
    mutationFn: () =>
      api.post('/locations/bulk-generate', {
        parentId: bulkParentId,
        type: bulkType,
        prefix: bulkPrefix.trim().toUpperCase(),
        count: Number(bulkCount),
      }),
    onSuccess: (res) => {
      invalidate()
      const createdCount = res.data?.data?.created ?? bulkCount
      toast.success(`Generated ${createdCount} locations`)
      setShowBulkDrawer(false)
    },
    onError: (err) => toast.error(getApiErrorMessage(err, 'Failed to bulk-generate locations')),
  })

  const columns: ColumnDef<any>[] = [
    {
      id: 'name',
      header: 'Location name',
      sortable: true,
      accessor: (r) => r.name || '',
      cell: (r) => <span className="font-medium text-slate-900">{r.name}</span>,
    },
    {
      id: 'code',
      header: 'Code',
      sortable: true,
      accessor: (r) => r.code || '',
      cell: (r) => <span className="font-mono text-xs text-slate-600">{r.code || '—'}</span>,
    },
    {
      id: 'type',
      header: 'Type',
      sortable: true,
      accessor: (r) => r.type || 'WAREHOUSE',
      cell: (r) => <StatusBadge status="APPROVED" label={r.type || 'Location'} tone="teal" />,
    },
    {
      id: 'status',
      header: 'Status',
      cell: (r) => (
        <StatusBadge status={r.isActive === false || r.is_active === false ? 'INACTIVE' : 'ACTIVE'} />
      ),
    },
    {
      id: 'actions',
      header: '',
      align: 'right',
      cell: (r) => {
        const isAct = r.isActive !== false && r.is_active !== false
        return (
          <div className="inline-flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
            <Button size="sm" variant="outline" icon={<Pencil className="w-3 h-3" />} onClick={() => openEdit(r)}>
              Edit
            </Button>
            <Button
              size="sm"
              variant="outline"
              icon={<Power className="w-3 h-3" />}
              loading={toggleStatusMutation.isPending}
              onClick={() => toggleStatusMutation.mutate(r)}
            >
              {isAct ? 'Deactivate' : 'Activate'}
            </Button>
          </div>
        )
      },
    },
  ]

  const renderTreeNode = (node: any, depth = 0) => {
    const hasChildren = Array.isArray(node.children) && node.children.length > 0
    const isOpen = expanded[node.id] ?? depth < 2
    const matchesSearch =
      !search.trim() ||
      String(node.name || '').toLowerCase().includes(search.toLowerCase()) ||
      String(node.code || '').toLowerCase().includes(search.toLowerCase())
    if (!matchesSearch && !hasChildren) return null

    return (
      <div key={node.id} className="select-none">
        <div
          className="flex items-center justify-between gap-3 py-2 px-3 rounded-lg hover:bg-slate-50 border border-transparent hover:border-slate-200"
          style={{ marginLeft: `${depth * 20}px` }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setExpanded((p) => ({ ...p, [node.id]: !isOpen }))}
              className="w-5 h-5 flex items-center justify-center rounded hover:bg-slate-200/70 text-slate-500"
              disabled={!hasChildren}
            >
              {hasChildren ? (
                isOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />
              ) : (
                <span className="w-1.5 h-1.5 rounded-full bg-slate-300" />
              )}
            </button>
            <span className="font-medium text-sm text-slate-900 truncate">{node.name}</span>
            <span className="font-mono text-xs px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">{node.code}</span>
            <StatusBadge status="APPROVED" label={node.type} tone="teal" />
            {hasChildren && (
              <span className="text-xs text-slate-400">({node.children.length})</span>
            )}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {node.type !== 'POSITION' && (
              <Button size="sm" variant="outline" onClick={() => openCreate(node)}>
                + Child
              </Button>
            )}
            <Button size="sm" variant="outline" icon={<Pencil className="w-3 h-3" />} onClick={() => openEdit(node)}>
              Edit
            </Button>
            <Button
              size="sm"
              variant="outline"
              icon={<Power className="w-3 h-3" />}
              onClick={() => toggleStatusMutation.mutate(node)}
            >
              Deactivate
            </Button>
          </div>
        </div>
        {hasChildren && isOpen && (
          <div className="space-y-0.5">
            {node.children.map((ch: any) => renderTreeNode(ch, depth + 1))}
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Locations, Racks & Store Tree"
        description="Configure floors, departments, storage racks, shelves, and positions."
        breadcrumbs={[{ label: 'Administration' }, { label: 'Locations' }]}
        secondaryActions={
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              icon={<FolderTree className="w-3.5 h-3.5" />}
              onClick={() => {
                const firstParent = locations.find((l) => l.type !== 'POSITION' && l.isActive !== false)
                setBulkParentId(firstParent?.id || '')
                setShowBulkDrawer(true)
              }}
            >
              Bulk Generate
            </Button>
            <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
              <button
                type="button"
                onClick={() => setViewMode('tree')}
                className={viewMode === 'tree' ? 'px-2.5 py-1.5 rounded-md text-xs font-medium bg-indigo-600 text-white inline-flex items-center gap-1' : 'px-2.5 py-1.5 rounded-md text-xs font-medium text-slate-600 inline-flex items-center gap-1'}
              >
                <Layers className="w-3.5 h-3.5" />
                Tree
              </button>
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={viewMode === 'table' ? 'px-2.5 py-1.5 rounded-md text-xs font-medium bg-indigo-600 text-white inline-flex items-center gap-1' : 'px-2.5 py-1.5 rounded-md text-xs font-medium text-slate-600 inline-flex items-center gap-1'}
              >
                <List className="w-3.5 h-3.5" />
                Table
              </button>
            </div>
          </div>
        }
        primaryAction={
          <Button variant="primary" icon={<Plus className="w-4 h-4" />} onClick={() => openCreate()}>
            Add Location
          </Button>
        }
      />

      <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
        <div className="flex-1 min-w-0">
          <FilterBar
            search={search}
            onSearchChange={setSearch}
            searchPlaceholder="Search by name, code, or type…"
            chips={[
              { key: 'ALL', label: 'All', count: locations.length },
              { key: 'ACTIVE', label: 'Active' },
              { key: 'INACTIVE', label: 'Inactive' },
            ]}
            activeChip={statusFilter}
            onChipChange={(k) => {
              setStatusFilter(k as 'ALL' | 'ACTIVE' | 'INACTIVE')
              if (k === 'INACTIVE') setViewMode('table')
            }}
            onReset={() => {
              setSearch('')
              setStatusFilter('ALL')
              setTypeFilter('ALL')
            }}
          />
        </div>
        <div className="w-full sm:w-44 shrink-0">
          <SearchableCombobox
            options={[{ value: 'ALL', label: 'All types' }, ...TYPE_OPTIONS]}
            value={typeFilter}
            onChange={(v) => {
              setTypeFilter(v)
              if (v !== 'ALL') setViewMode('table')
            }}
          />
        </div>
      </div>

      {error ? (
        <ErrorState message={getApiErrorMessage(error)} onRetry={refetch} />
      ) : viewMode === 'tree' ? (
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          {treeLoading ? (
            <div className="space-y-2">
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-5/6 ml-5" />
              <Skeleton className="h-9 w-4/6 ml-10" />
            </div>
          ) : treeNodes.length === 0 ? (
            <EmptyState
              icon={<Warehouse className="w-6 h-6" />}
              title="No location hierarchy yet"
              description="Start by adding a Floor, then add Racks, Shelves, and Positions."
              action={<Button variant="primary" onClick={() => openCreate()}>Add Floor</Button>}
            />
          ) : (
            <div className="space-y-1">
              {treeNodes.map((n) => renderTreeNode(n, 0))}
            </div>
          )}
        </div>
      ) : (
        <DataTable
          data={filtered}
          columns={columns}
          getRowId={(r, i) => r.id || r.code || String(i)}
          isLoading={isLoading}
          error={error}
          onRetry={refetch}
          exportFilename="solecontrol-locations"
          emptyIcon={<Warehouse className="w-6 h-6" />}
          emptyTitle="No locations configured"
          emptyDescription="Add warehouse racks or display shelves to organize footwear stock."
        />
      )}

      {/* Add / Edit Location Drawer */}
      <Drawer
        open={showDrawer}
        onClose={() => {
          setShowDrawer(false)
          setEditingLoc(null)
        }}
        title={editingLoc ? `Edit Location — ${editingLoc.name}` : 'Add Location'}
        isDirty={Boolean(name || code)}
        footer={
          <>
            <Button variant="outline" onClick={() => setShowDrawer(false)}>Cancel</Button>
            <Button
              variant="primary"
              loading={saveMutation.isPending}
              onClick={() => {
                if (!name.trim() || !code.trim()) {
                  toast.error('Location name and code are required')
                  return
                }
                if (parentId) {
                  const p = locations.find((l) => l.id === parentId)
                  if (p && (HIERARCHY_ORDER[type] ?? 0) <= (HIERARCHY_ORDER[p.type] ?? 0)) {
                    toast.error(`${type} cannot be placed under ${p.type}`)
                    return
                  }
                }
                saveMutation.mutate()
              }}
            >
              {editingLoc ? 'Save Changes' : 'Save Location'}
            </Button>
          </>
        }
      >
        <FormField label="Location name" required>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Rack R4 - Running Wall"
            className={inputBaseClass}
          />
        </FormField>
        <FormField label="Code" required>
          <input
            type="text"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="e.g. RCK-R4"
            className={`${inputBaseClass} font-mono`}
          />
        </FormField>
        <FormField label="Location type" required>
          <SearchableCombobox
            options={TYPE_OPTIONS}
            value={type}
            onChange={(v) => {
              setType(v)
              setParentId('')
            }}
          />
        </FormField>
        <FormField label="Parent location" helperText="Must be a higher level (Floor → Dept → Rack → Shelf → Position).">
          <SearchableCombobox
            options={[
              { value: '', label: 'Top level (no parent)' },
              ...validParents.map((l) => ({ value: l.id, label: `${l.name} (${l.code}) · ${l.type}` })),
            ]}
            value={parentId}
            onChange={setParentId}
            placeholder="Select parent location…"
          />
        </FormField>
      </Drawer>

      {/* Bulk Generate Drawer */}
      <Drawer
        open={showBulkDrawer}
        onClose={() => setShowBulkDrawer(false)}
        title="Bulk Generate Locations"
        subtitle="Create numbered racks, shelves, or positions under a parent."
        footer={
          <>
            <Button variant="outline" onClick={() => setShowBulkDrawer(false)}>Cancel</Button>
            <Button
              variant="primary"
              loading={bulkMutation.isPending}
              onClick={() => {
                if (!bulkParentId || !bulkPrefix.trim() || bulkCount < 1 || bulkCount > 100) {
                  toast.error('Parent, prefix, and count (1–100) are required')
                  return
                }
                bulkMutation.mutate()
              }}
            >
              Generate {bulkCount} Locations
            </Button>
          </>
        }
      >
        <FormField label="Parent location" required>
          <SearchableCombobox
            options={locations
              .filter((l) => l.type !== 'POSITION' && l.isActive !== false)
              .map((l) => ({ value: l.id, label: `${l.name} (${l.code}) · ${l.type}` }))}
            value={bulkParentId}
            onChange={setBulkParentId}
            placeholder="Select parent location…"
          />
        </FormField>
        <FormField label="Child type" required>
          <SearchableCombobox
            options={TYPE_OPTIONS.filter((t) => t.value !== 'FLOOR')}
            value={bulkType}
            onChange={setBulkType}
          />
        </FormField>
        <FormField label="Code prefix" required helperText="Generates PREFIX-01, PREFIX-02, …">
          <input
            type="text"
            value={bulkPrefix}
            onChange={(e) => setBulkPrefix(e.target.value.toUpperCase())}
            className={`${inputBaseClass} font-mono`}
          />
        </FormField>
        <FormField label="Count (1–100)" required>
          <input
            type="number"
            min={1}
            max={100}
            value={bulkCount}
            onChange={(e) => setBulkCount(Number(e.target.value))}
            className={inputBaseClass}
          />
        </FormField>
      </Drawer>
    </div>
  )
}
