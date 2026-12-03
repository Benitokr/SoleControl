import { useState, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Database, Plus, LayoutGrid, List, Check, ChevronDown, ChevronUp, Pencil, Power } from 'lucide-react'
import { api } from '../lib/api'
import { formatINR, formatDateIN, getApiErrorMessage } from '../lib/format'
import {
  PageHeader, FilterBar, DataTable, StatusBadge, Button, Drawer,
  FormField, MoneyInput, SearchableCombobox, inputBaseClass, ColumnDef, EmptyState,
} from '../components/ui'
import { ArticleCard, ColourSwatch } from '../components/footwear'

function resolveArticleMrp(art: any): number | null {
  const raw = art?.baseMrp ?? art?.mrp ?? art?.baseSellingPrice ?? art?.selling_price
  if (raw === null || raw === undefined || raw === '') return null
  const n = Number(raw)
  return Number.isFinite(n) && n > 0 ? n : null
}

export function MastersPage() {
  const navigate = useNavigate()
  const qc = useQueryClient()

  const [search, setSearch] = useState('')
  const [brandFilter, setBrandFilter] = useState('ALL')
  const [catFilter, setCatFilter] = useState('ALL')
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL')
  const [articleView, setArticleView] = useState<'table' | 'cards'>('table')
  const [showManageLists, setShowManageLists] = useState(false)

  // Inline quick-add state per list
  const [addingList, setAddingList] = useState<'brands' | 'categories' | 'sizes' | 'colours' | null>(null)
  const [inlineName, setInlineName] = useState('')
  const [inlineCode, setInlineCode] = useState('')
  const [inlineHex, setInlineHex] = useState('#0D9488')

  // Inline edit state for brands/categories
  const [editingMaster, setEditingMaster] = useState<{ listKey: 'brands' | 'categories'; id: string; name: string; code: string } | null>(null)

  // Article detail drawer & edit
  const [selectedArticle, setSelectedArticle] = useState<any | null>(null)
  const [detailTab, setDetailTab] = useState<'overview' | 'variants' | 'stock' | 'purchases' | 'sales' | 'price'>('overview')
  const [isEditingArticle, setIsEditingArticle] = useState(false)
  const [editArtName, setEditArtName] = useState('')
  const [editArtCode, setEditArtCode] = useState('')
  const [editArtBrandId, setEditArtBrandId] = useState('')
  const [editArtCategoryId, setEditArtCategoryId] = useState('')
  const [editArtHsn, setEditArtHsn] = useState('')
  const [editArtMrp, setEditArtMrp] = useState(0)
  const [editArtCost, setEditArtCost] = useState(0)
  const [editArtSelling, setEditArtSelling] = useState(0)

  const { data: articlesData, isLoading, error, refetch } = useQuery({
    queryKey: ['masters', 'articles'],
    queryFn: () => api.get('/masters/articles').then((r) => r.data?.data ?? []),
  })
  const { data: brandsData } = useQuery({
    queryKey: ['masters', 'brands'],
    queryFn: () => api.get('/masters/brands').then((r) => r.data?.data ?? []),
  })
  const { data: categoriesData } = useQuery({
    queryKey: ['masters', 'categories'],
    queryFn: () => api.get('/masters/categories').then((r) => r.data?.data ?? []),
  })
  const { data: sizesData } = useQuery({
    queryKey: ['masters', 'sizes'],
    queryFn: () => api.get('/masters/sizes').then((r) => r.data?.data ?? []),
  })
  const { data: coloursData } = useQuery({
    queryKey: ['masters', 'colours'],
    queryFn: () => api.get('/masters/colours').then((r) => r.data?.data ?? []),
  })
  const { data: stockData } = useQuery({
    queryKey: ['inventory-stock'],
    queryFn: () => api.get('/inventory/stock').then((r) => r.data?.data ?? []),
  })

  const articles: any[] = Array.isArray(articlesData) ? articlesData : []
  const brands: any[] = Array.isArray(brandsData) ? brandsData : []
  const categories: any[] = Array.isArray(categoriesData) ? categoriesData : []
  const sizes: any[] = Array.isArray(sizesData) ? sizesData : []
  const colours: any[] = Array.isArray(coloursData) ? coloursData : []
  const stockRows: any[] = Array.isArray(stockData) ? stockData : []

  // Setup progress steps
  const setupSteps = [
    { key: 'brands', label: 'Brands', count: brands.length },
    { key: 'categories', label: 'Categories', count: categories.length },
    { key: 'sizes', label: 'Sizes', count: sizes.length },
    { key: 'colours', label: 'Colours', count: colours.length },
    { key: 'hsn', label: 'HSN & GST', count: categories.length > 0 ? categories.length : 3 },
    { key: 'articles', label: 'Articles', count: articles.length },
  ]
  const firstIncompleteIdx = setupSteps.findIndex((s) => s.count === 0)

  // Enrich articles with stock & variant counts
  const enrichedArticles = useMemo(() => {
    return articles.map((a) => {
      const matchingStock = stockRows.filter(
        (s) =>
          String(s.article_name || s.articleName || '').toLowerCase() ===
          String(a.name || '').toLowerCase()
      )
      const totalStock = matchingStock.reduce((sum, s) => sum + Number(s.quantity || 0), 0)
      return {
        ...a,
        brandName: a.brand?.name || a.brandName || '—',
        categoryName: a.category?.name || a.categoryName || '—',
        totalStock,
        variantCount: a._count?.variants ?? matchingStock.length,
        variantsList: matchingStock,
      }
    })
  }, [articles, stockRows])

  const filteredArticles = useMemo(() => {
    const q = search.trim().toLowerCase()
    return enrichedArticles.filter((a) => {
      if (brandFilter !== 'ALL' && a.brandName !== brandFilter) return false
      if (catFilter !== 'ALL' && a.categoryName !== catFilter) return false
      const isAct = a.is_active !== false && a.isActive !== false
      if (statusFilter === 'ACTIVE' && !isAct) return false
      if (statusFilter === 'INACTIVE' && isAct) return false
      if (!q) return true
      return (
        String(a.name || '').toLowerCase().includes(q) ||
        String(a.code || '').toLowerCase().includes(q) ||
        String(a.brandName || '').toLowerCase().includes(q)
      )
    })
  }, [enrichedArticles, brandFilter, catFilter, statusFilter, search])

  const addMasterMutation = useMutation({
    mutationFn: (listKey: 'brands' | 'categories' | 'sizes' | 'colours') =>
      api.post(`/masters/${listKey}`, {
        name: inlineName.trim(),
        code: (inlineCode || inlineName.slice(0, 4)).toUpperCase(),
        hex: listKey === 'colours' ? inlineHex : undefined,
      }),
    onSuccess: (_res, listKey) => {
      qc.invalidateQueries({ queryKey: ['masters', listKey] })
      toast.success('Added to catalog list')
      setAddingList(null)
      setInlineName('')
      setInlineCode('')
    },
    onError: (err) => toast.error(getApiErrorMessage(err, 'Failed to add item')),
  })

  const updateMasterMutation = useMutation({
    mutationFn: (m: { listKey: 'brands' | 'categories'; id: string; name: string; code: string }) =>
      api.put(`/masters/${m.listKey}/${m.id}`, { name: m.name.trim(), code: m.code.trim().toUpperCase() }),
    onSuccess: (_res, m) => {
      qc.invalidateQueries({ queryKey: ['masters', m.listKey] })
      qc.invalidateQueries({ queryKey: ['masters', 'articles'] })
      toast.success('Catalog item updated')
      setEditingMaster(null)
    },
    onError: (err) => toast.error(getApiErrorMessage(err, 'Failed to update item')),
  })

  const toggleMasterStatusMutation = useMutation({
    mutationFn: ({ listKey, item }: { listKey: 'brands' | 'categories'; item: any }) => {
      const isAct = item.isActive !== false && item.is_active !== false
      return api.post(`/masters/${listKey}/${item.id}/${isAct ? 'deactivate' : 'activate'}`)
    },
    onSuccess: (_res, { listKey, item }) => {
      qc.invalidateQueries({ queryKey: ['masters', listKey] })
      const wasAct = item.isActive !== false && item.is_active !== false
      toast.success(wasAct ? 'Deactivated' : 'Activated')
    },
    onError: (err) => toast.error(getApiErrorMessage(err, 'Cannot change status (may have active articles)')),
  })

  const updateArticleMutation = useMutation({
    mutationFn: () =>
      api.put(`/masters/articles/${selectedArticle.id}`, {
        name: editArtName.trim(),
        code: editArtCode.trim().toUpperCase(),
        brandId: editArtBrandId,
        categoryId: editArtCategoryId,
        hsn: editArtHsn.trim() || undefined,
        mrp: Number(editArtMrp),
        costPrice: Number(editArtCost),
        sellingPrice: Number(editArtSelling || editArtMrp),
      }),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['masters', 'articles'] })
      toast.success('Article updated')
      const updated = res.data?.data
      if (updated) {
        setSelectedArticle((prev: any) => ({
          ...prev,
          ...updated,
          code: updated.articleNumber ?? updated.code,
          hsn: updated.hsnCode ?? updated.hsn,
          mrp: updated.baseMrp ?? updated.mrp,
          costPrice: updated.baseCostPrice ?? updated.costPrice,
          sellingPrice: updated.baseSellingPrice ?? updated.sellingPrice,
          brandName: updated.brand?.name || prev?.brandName || '—',
          categoryName: updated.category?.name || prev?.categoryName || '—',
        }))
      }
      setIsEditingArticle(false)
    },
    onError: (err) => toast.error(getApiErrorMessage(err, 'Failed to update article')),
  })

  const toggleArticleStatusMutation = useMutation({
    mutationFn: (art: any) => {
      const isAct = art.isActive !== false && art.is_active !== false
      return api.post(`/masters/articles/${art.id}/${isAct ? 'deactivate' : 'activate'}`)
    },
    onSuccess: (res, art) => {
      qc.invalidateQueries({ queryKey: ['masters', 'articles'] })
      const wasAct = art.isActive !== false && art.is_active !== false
      toast.success(wasAct ? 'Article deactivated' : 'Article activated')
      const updated = res.data?.data
      setSelectedArticle((prev: any) => (prev ? { ...prev, isActive: updated?.isActive ?? !wasAct } : null))
    },
    onError: (err) => toast.error(getApiErrorMessage(err, 'Failed to update article status')),
  })

  const openArticleDrawer = (art: any) => {
    setSelectedArticle(art)
    setDetailTab('overview')
    setIsEditingArticle(false)
    setEditArtName(art.name || '')
    setEditArtCode(art.articleNumber || art.code || '')
    setEditArtBrandId(art.brandId || art.brand?.id || '')
    setEditArtCategoryId(art.categoryId || art.category?.id || '')
    setEditArtHsn(art.hsnCode || art.hsn || '')
    setEditArtMrp(Number(art.baseMrp ?? art.mrp ?? 0))
    setEditArtCost(Number(art.baseCostPrice ?? art.costPrice ?? 0))
    setEditArtSelling(Number(art.baseSellingPrice ?? art.sellingPrice ?? art.baseMrp ?? art.mrp ?? 0))
  }

  const columns: ColumnDef<any>[] = [
    {
      id: 'name',
      header: 'Article',
      sortable: true,
      accessor: (r) => r.name || '',
      cell: (r) => (
        <div>
          <p className="font-medium text-slate-900">{r.name}</p>
          {r.code && <p className="font-mono text-xs text-slate-500">{r.code}</p>}
        </div>
      ),
    },
    { id: 'brand', header: 'Brand', cell: (r) => r.brandName },
    { id: 'category', header: 'Category', cell: (r) => r.categoryName },
    { id: 'hsn', header: 'HSN', cell: (r) => <span className="font-mono text-xs">{r.hsnCode || r.hsn || '—'}</span> },
    {
      id: 'mrp',
      header: 'MRP',
      align: 'right',
      sortable: true,
      accessor: (r) => resolveArticleMrp(r) ?? 0,
      cell: (r) => {
        const val = resolveArticleMrp(r)
        return val !== null ? formatINR(val) : '—'
      },
    },
    {
      id: 'variants',
      header: 'Variants',
      align: 'right',
      cell: (r) => <span className="tabular-nums">{r.variantCount}</span>,
    },
    {
      id: 'stock',
      header: 'Stock',
      align: 'right',
      cell: (r) => <span className="font-semibold tabular-nums">{r.totalStock}</span>,
    },
    {
      id: 'status',
      header: 'Status',
      cell: (r) => <StatusBadge status={r.is_active === false || r.isActive === false ? 'INACTIVE' : 'ACTIVE'} />,
    },
  ]

  return (
    <div className="space-y-5">
      <PageHeader
        title="Footwear Catalog & Master Data"
        description="Unified catalog for footwear articles, variants, brands, categories, sizes, colours, and HSN slabs."
        breadcrumbs={[{ label: 'Administration' }, { label: 'Master Data (Catalog)' }]}
        secondaryActions={
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setShowManageLists((s) => !s)}
              icon={showManageLists ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            >
              Manage lists
            </Button>
            <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
              <button
                type="button"
                onClick={() => setArticleView('table')}
                className={articleView === 'table' ? 'px-2.5 py-1.5 rounded-md text-xs font-medium bg-indigo-600 text-white' : 'px-2.5 py-1.5 rounded-md text-xs font-medium text-slate-600'}
              >
                <List className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setArticleView('cards')}
                className={articleView === 'cards' ? 'px-2.5 py-1.5 rounded-md text-xs font-medium bg-indigo-600 text-white' : 'px-2.5 py-1.5 rounded-md text-xs font-medium text-slate-600'}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        }
        primaryAction={
          <Button variant="primary" icon={<Plus className="w-4 h-4" />} onClick={() => navigate('/masters/articles/new')}>
            New Article
          </Button>
        }
      />

      {/* Setup Progress Row */}
      <div className="bg-white rounded-xl border border-slate-200 p-4">
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-medium text-slate-500">Catalog setup progress</span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          {setupSteps.map((step, idx) => {
            const done = step.count > 0
            const isNext = idx === firstIncompleteIdx
            return (
              <button
                key={step.key}
                type="button"
                onClick={() => {
                  if (step.key === 'articles') navigate('/masters/articles/new')
                  else setShowManageLists(true)
                }}
                className={
                  isNext
                    ? 'p-2.5 rounded-lg border-2 border-teal-600 bg-indigo-50/50 text-left'
                    : 'p-2.5 rounded-lg border border-slate-200 hover:border-slate-300 bg-slate-50/50 text-left'
                }
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-700">{step.label}</span>
                  {done ? (
                    <span className="w-4 h-4 rounded-full bg-emerald-600 text-white flex items-center justify-center">
                      <Check className="w-2.5 h-2.5" />
                    </span>
                  ) : null}
                </div>
                <p className="text-sm font-semibold tabular-nums text-slate-900 mt-1">{step.count}</p>
              </button>
            )
          })}
        </div>
      </div>

      {/* Inline Manage Lists Panel */}
      {showManageLists && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {(
            [
              ['brands', 'Brands', brands],
              ['categories', 'Categories', categories],
              ['sizes', 'Sizes', sizes],
              ['colours', 'Colours', colours],
            ] as const
          ).map(([key, title, list]) => (
            <div key={key} className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900">
                  {title} ({list.length})
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    setAddingList(addingList === key ? null : key)
                    setInlineName('')
                    setInlineCode('')
                  }}
                  className="text-xs font-medium text-indigo-700 hover:underline inline-flex items-center gap-0.5"
                >
                  <Plus className="w-3.5 h-3.5" /> Add
                </button>
              </div>

              {addingList === key && (
                <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
                  <input
                    type="text"
                    value={inlineName}
                    onChange={(e) => setInlineName(e.target.value)}
                    placeholder={`New ${title.slice(0, -1)} name`}
                    className={inputBaseClass}
                  />
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={inlineCode}
                      onChange={(e) => setInlineCode(e.target.value.toUpperCase())}
                      placeholder="Code"
                      className={`${inputBaseClass} font-mono`}
                    />
                    {key === 'colours' && (
                      <input
                        type="color"
                        value={inlineHex}
                        onChange={(e) => setInlineHex(e.target.value)}
                        className="h-9 w-12 rounded border border-slate-200"
                      />
                    )}
                  </div>
                  <Button
                    size="sm"
                    variant="primary"
                    className="w-full"
                    loading={addMasterMutation.isPending}
                    onClick={() => {
                      if (!inlineName.trim()) {
                        toast.error('Name is required')
                        return
                      }
                      addMasterMutation.mutate(key)
                    }}
                  >
                    Save
                  </Button>
                </div>
              )}

              <div className="max-h-52 overflow-y-auto divide-y divide-slate-100 text-xs">
                {list.length === 0 ? (
                  <p className="text-slate-400 py-3 text-center">Empty list</p>
                ) : (
                  list.map((item: any) => {
                    const isEditingThis =
                      (key === 'brands' || key === 'categories') &&
                      editingMaster?.listKey === key &&
                      editingMaster?.id === item.id
                    const isAct = item.isActive !== false && item.is_active !== false
                    return isEditingThis ? (
                      <div key={item.id} className="py-2 space-y-1.5">
                        <input
                          type="text"
                          value={editingMaster.name}
                          onChange={(e) => setEditingMaster({ ...editingMaster, name: e.target.value })}
                          className={inputBaseClass}
                        />
                        <div className="flex gap-1.5">
                          <input
                            type="text"
                            value={editingMaster.code}
                            onChange={(e) => setEditingMaster({ ...editingMaster, code: e.target.value.toUpperCase() })}
                            className={`${inputBaseClass} font-mono`}
                          />
                          <Button
                            size="sm"
                            variant="primary"
                            loading={updateMasterMutation.isPending}
                            onClick={() => updateMasterMutation.mutate(editingMaster)}
                          >
                            Save
                          </Button>
                          <Button size="sm" variant="outline" onClick={() => setEditingMaster(null)}>
                            Cancel
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <div key={item.id || item.name} className="py-1.5 flex items-center justify-between gap-2">
                        <div className="min-w-0 flex items-center gap-1.5">
                          {key === 'colours' ? (
                            <ColourSwatch name={item.name} hex={item.hex} />
                          ) : (
                            <span className={`font-medium truncate ${isAct ? 'text-slate-800' : 'text-slate-400 line-through'}`}>
                              {item.name}
                            </span>
                          )}
                          {item.code && <span className="font-mono text-slate-400">{item.code}</span>}
                        </div>
                        {(key === 'brands' || key === 'categories') && (
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              title="Edit"
                              onClick={() =>
                                setEditingMaster({ listKey: key, id: item.id, name: item.name, code: item.code || '' })
                              }
                              className="p-1 rounded hover:bg-slate-100 text-slate-500 hover:text-slate-800"
                            >
                              <Pencil className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              title={isAct ? 'Deactivate' : 'Activate'}
                              onClick={() => toggleMasterStatusMutation.mutate({ listKey: key, item })}
                              className="p-1 rounded hover:bg-slate-100 text-slate-500 hover:text-slate-800"
                            >
                              <Power className="w-3 h-3" />
                            </button>
                          </div>
                        )}
                      </div>
                    )
                  })
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Main Catalog View: Left Filters + Right Articles */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <aside className="lg:col-span-3 bg-white rounded-xl border border-slate-200 p-4 space-y-4">
          <div>
            <h3 className="text-xs font-semibold text-slate-700 mb-2">Brands</h3>
            <div className="space-y-1 max-h-40 overflow-y-auto">
              <button
                type="button"
                onClick={() => setBrandFilter('ALL')}
                className={brandFilter === 'ALL' ? 'w-full text-left px-2 py-1 rounded text-xs font-medium bg-indigo-50 text-teal-800' : 'w-full text-left px-2 py-1 rounded text-xs text-slate-600 hover:bg-slate-50'}
              >
                All brands ({enrichedArticles.length})
              </button>
              {brands.map((b: any) => (
                <button
                  key={b.id || b.name}
                  type="button"
                  onClick={() => setBrandFilter(b.name)}
                  className={brandFilter === b.name ? 'w-full text-left px-2 py-1 rounded text-xs font-medium bg-indigo-50 text-teal-800' : 'w-full text-left px-2 py-1 rounded text-xs text-slate-600 hover:bg-slate-50'}
                >
                  {b.name}
                </button>
              ))}
            </div>
          </div>

          <div className="border-t border-slate-100 pt-3">
            <h3 className="text-xs font-semibold text-slate-700 mb-2">Categories</h3>
            <div className="space-y-1 max-h-40 overflow-y-auto">
              <button
                type="button"
                onClick={() => setCatFilter('ALL')}
                className={catFilter === 'ALL' ? 'w-full text-left px-2 py-1 rounded text-xs font-medium bg-indigo-50 text-teal-800' : 'w-full text-left px-2 py-1 rounded text-xs text-slate-600 hover:bg-slate-50'}
              >
                All categories
              </button>
              {categories.map((c: any) => (
                <button
                  key={c.id || c.name}
                  type="button"
                  onClick={() => setCatFilter(c.name)}
                  className={catFilter === c.name ? 'w-full text-left px-2 py-1 rounded text-xs font-medium bg-indigo-50 text-teal-800' : 'w-full text-left px-2 py-1 rounded text-xs text-slate-600 hover:bg-slate-50'}
                >
                  {c.name}
                </button>
              ))}
            </div>
          </div>
        </aside>

        <div className="lg:col-span-9 space-y-4 min-w-0">
          <FilterBar
            search={search}
            onSearchChange={setSearch}
            searchPlaceholder="Search articles by name, code, or brand…"
            chips={[
              { key: 'ALL', label: 'All', count: enrichedArticles.length },
              { key: 'ACTIVE', label: 'Active' },
              { key: 'INACTIVE', label: 'Inactive' },
            ]}
            activeChip={statusFilter}
            onChipChange={(k) => setStatusFilter(k as any)}
            onReset={() => {
              setSearch('')
              setBrandFilter('ALL')
              setCatFilter('ALL')
              setStatusFilter('ALL')
            }}
          />

          {articleView === 'cards' ? (
            filteredArticles.length === 0 ? (
              <EmptyState
                icon={<Database className="w-6 h-6" />}
                title="No articles match"
                description="Create a footwear article or clear your filters."
                action={
                  <Button variant="primary" onClick={() => navigate('/masters/articles/new')}>
                    New Article
                  </Button>
                }
              />
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                {filteredArticles.map((art) => (
                  <ArticleCard
                    key={art.id || art.name}
                    name={art.name}
                    brand={art.brandName}
                    sku={art.code}
                    mrp={resolveArticleMrp(art)}
                    stockQty={art.totalStock}
                    onClick={() => openArticleDrawer(art)}
                  />
                ))}
              </div>
            )
          ) : (
            <DataTable
              data={filteredArticles}
              columns={columns}
              getRowId={(r, i) => r.id || r.name || String(i)}
              isLoading={isLoading}
              error={error}
              onRetry={refetch}
              onRowClick={openArticleDrawer}
              exportFilename="solecontrol-articles"
              emptyIcon={<Database className="w-6 h-6" />}
              emptyTitle="No footwear articles yet"
              emptyDescription="Create your first article to generate size-run SKU variants."
              emptyAction={
                <Button variant="primary" onClick={() => navigate('/masters/articles/new')}>
                  New Article
                </Button>
              }
            />
          )}
        </div>
      </div>

      {/* Article Detail Drawer with 6 tabs */}
      <Drawer
        open={!!selectedArticle}
        onClose={() => {
          setSelectedArticle(null)
          setIsEditingArticle(false)
        }}
        title={selectedArticle?.name || 'Article Details'}
        subtitle={`${selectedArticle?.brandName || ''} · HSN ${selectedArticle?.hsnCode || selectedArticle?.hsn || '—'}`}
        width="xl"
        footer={
          selectedArticle && isEditingArticle ? (
            <>
              <Button variant="outline" onClick={() => setIsEditingArticle(false)}>Cancel</Button>
              <Button
                variant="primary"
                loading={updateArticleMutation.isPending}
                onClick={() => {
                  if (!editArtName.trim() || !editArtCode.trim()) {
                    toast.error('Article name and code are required')
                    return
                  }
                  if (editArtMrp <= 0) {
                    toast.error('MRP must be greater than 0')
                    return
                  }
                  updateArticleMutation.mutate()
                }}
              >
                Save Changes
              </Button>
            </>
          ) : undefined
        }
      >
        {selectedArticle && (
          <div className="space-y-4 text-sm">
            <div className="flex gap-1 bg-slate-100 p-1 rounded-lg overflow-x-auto">
              {(
                [
                  ['overview', 'Overview'],
                  ['variants', 'Variants & barcodes'],
                  ['stock', 'Stock by location'],
                  ['purchases', 'Purchase history'],
                  ['sales', 'Sales history'],
                  ['price', 'Price history'],
                ] as const
              ).map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => {
                    setDetailTab(k)
                    setIsEditingArticle(false)
                  }}
                  className={
                    detailTab === k
                      ? 'px-2.5 py-1 rounded bg-white text-xs font-medium text-slate-900 shadow-xs whitespace-nowrap'
                      : 'px-2.5 py-1 text-xs text-slate-600 whitespace-nowrap'
                  }
                >
                  {lbl}
                </button>
              ))}
            </div>

            {detailTab === 'overview' && (
              isEditingArticle ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <FormField label="Article name" required>
                    <input type="text" value={editArtName} onChange={(e) => setEditArtName(e.target.value)} className={inputBaseClass} />
                  </FormField>
                  <FormField label="Article code" required>
                    <input type="text" value={editArtCode} onChange={(e) => setEditArtCode(e.target.value.toUpperCase())} className={`${inputBaseClass} font-mono`} />
                  </FormField>
                  <FormField label="Brand">
                    <SearchableCombobox
                      options={brands.map((b: any) => ({ value: b.id, label: b.name }))}
                      value={editArtBrandId}
                      onChange={setEditArtBrandId}
                    />
                  </FormField>
                  <FormField label="Category">
                    <SearchableCombobox
                      options={categories.map((c: any) => ({ value: c.id, label: c.name }))}
                      value={editArtCategoryId}
                      onChange={setEditArtCategoryId}
                    />
                  </FormField>
                  <FormField label="HSN code">
                    <input type="text" value={editArtHsn} onChange={(e) => setEditArtHsn(e.target.value)} className={`${inputBaseClass} font-mono`} />
                  </FormField>
                  <FormField label="Base cost price">
                    <MoneyInput value={editArtCost} onChange={setEditArtCost} />
                  </FormField>
                  <FormField label="Base MRP" required>
                    <MoneyInput value={editArtMrp} onChange={setEditArtMrp} />
                  </FormField>
                  <FormField label="Selling price">
                    <MoneyInput value={editArtSelling} onChange={setEditArtSelling} />
                  </FormField>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-3 p-4 rounded-lg bg-slate-50 border border-slate-200">
                    <div>
                      <p className="text-xs text-slate-500">Status</p>
                      <div className="mt-1">
                        <StatusBadge status={selectedArticle.is_active === false || selectedArticle.isActive === false ? 'INACTIVE' : 'ACTIVE'} />
                      </div>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500">Article code</p>
                      <p className="font-mono font-medium text-slate-900 mt-1">{selectedArticle.articleNumber || selectedArticle.code || '—'}</p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500">Brand</p>
                      <p className="font-medium text-slate-900">{selectedArticle.brandName}</p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500">Category</p>
                      <p className="font-medium text-slate-900">{selectedArticle.categoryName}</p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500">Default MRP</p>
                      <p className="font-semibold tabular-nums">
                        {(() => {
                          const val = resolveArticleMrp(selectedArticle)
                          return val !== null ? formatINR(val) : '—'
                        })()}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500">Total stock</p>
                      <p className="font-semibold tabular-nums">{selectedArticle.totalStock} pairs</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <Button variant="outline" icon={<Pencil className="w-3.5 h-3.5" />} onClick={() => setIsEditingArticle(true)}>
                      Edit Article
                    </Button>
                    <Button
                      variant={selectedArticle.is_active === false || selectedArticle.isActive === false ? 'primary' : 'outline'}
                      icon={<Power className="w-3.5 h-3.5" />}
                      loading={toggleArticleStatusMutation.isPending}
                      onClick={() => toggleArticleStatusMutation.mutate(selectedArticle)}
                    >
                      {selectedArticle.is_active === false || selectedArticle.isActive === false ? 'Activate' : 'Deactivate'}
                    </Button>
                  </div>
                </div>
              )
            )}

            {(detailTab === 'variants' || detailTab === 'stock') && (
              <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
                {selectedArticle.variantsList?.length === 0 ? (
                  <p className="p-4 text-xs text-slate-500 text-center">No variants in stock yet.</p>
                ) : (
                  selectedArticle.variantsList.map((v: any) => (
                    <div key={v.sku} className="px-3.5 py-2.5 flex items-center justify-between text-xs">
                      <div>
                        <span className="font-mono font-medium text-indigo-700">{v.sku}</span>
                        <span className="text-slate-500 ml-2">
                          {v.size_label || v.size || 'UK 8'} · {v.colour_name || v.colour || 'Standard'}
                        </span>
                      </div>
                      <span className="font-semibold tabular-nums">
                        {detailTab === 'stock' ? `${v.quantity ?? 0} pairs` : v.barcode || '—'}
                      </span>
                    </div>
                  ))
                )}
              </div>
            )}

            {(detailTab === 'purchases' || detailTab === 'sales' || detailTab === 'price') && (
              <div className="p-6 text-center border border-slate-200 rounded-lg text-xs text-slate-500">
                Article-level {detailTab} history is linked as transactions are posted. Last updated:{' '}
                {formatDateIN(selectedArticle.updatedAt || new Date())}
              </div>
            )}
          </div>
        )}
      </Drawer>
    </div>
  )
}
