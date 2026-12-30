import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2, Pencil } from 'lucide-react';
import { apiFetch } from '../../lib/api';

type RecipeItem = { id: string; ingredientProductId: string; ingredientName: string; ingredientSku: string; unitCode: string | null; quantity: number; notes: string | null };
type Recipe = { id: string; productId: string; productName: string; productSku: string; name: string; description: string | null; isActive: boolean; items: RecipeItem[] };
type Product = { id: string; name: string; sku: string; stockUnitCode: string | null };

export function RecipesPage() {
  const queryClient = useQueryClient();
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<Recipe | null>(null);

  const recipesQuery = useQuery({ queryKey: ['inventory-recipes'], queryFn: () => apiFetch<{ data: Recipe[] }>('/api/inventory/recipes') });
  const productsQuery = useQuery({ queryKey: ['inventory-products'], queryFn: () => apiFetch<{ data: Product[] }>('/api/inventory/products') });

  const recipes = recipesQuery.data?.data ?? [];
  const products = productsQuery.data?.data ?? [];

  const deleteMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/inventory/recipes/${id}`, { method: 'DELETE' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['inventory-recipes'] })
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Recipes / Bills of Materials</h1>
          <p className="text-sm text-slate-500 mt-1">Configure ingredient consumption for menu items.</p>
        </div>
        <button
          onClick={() => {
            setEditing(null);
            setShowModal(true);
          }}
          className="inline-flex items-center gap-2 rounded-lg bg-slate-900 text-white text-sm font-medium px-4 py-2"
        >
          <Plus className="h-4 w-4" /> New Recipe
        </button>
      </div>

      {deleteMut.isError && <div className="text-sm text-red-600">{(deleteMut.error as Error).message}</div>}

      <div className="grid gap-4 md:grid-cols-2">
        {recipes.map((r) => (
          <div key={r.id} className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
            <div className="flex items-start justify-between">
              <div>
                <h2 className="font-semibold text-slate-900">{r.name}</h2>
                <div className="text-xs text-slate-500">For {r.productName} ({r.productSku})</div>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => {
                    setEditing(r);
                    setShowModal(true);
                  }}
                  className="text-xs text-slate-700 inline-flex items-center gap-1"
                >
                  <Pencil className="h-3.5 w-3.5" /> Edit
                </button>
                <button
                  onClick={() => {
                    if (confirm('Delete this recipe?')) deleteMut.mutate(r.id);
                  }}
                  className="text-xs text-red-600 inline-flex items-center gap-1"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Delete
                </button>
              </div>
            </div>
            {r.description && <p className="text-xs text-slate-500">{r.description}</p>}
            <ul className="text-sm text-slate-700 space-y-1">
              {r.items.map((i) => (
                <li key={i.id} className="flex justify-between border-b border-slate-100 pb-1">
                  <span>{i.ingredientName} <span className="text-xs text-slate-400">({i.ingredientSku})</span></span>
                  <span className="font-medium">{i.quantity} {i.unitCode ?? ''}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
        {recipes.length === 0 && (
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-sm text-slate-500 text-center md:col-span-2">
            No recipes configured yet.
          </div>
        )}
      </div>

      {showModal && (
        <RecipeModal
          recipe={editing}
          products={products}
          onClose={() => setShowModal(false)}
          onSaved={() => {
            setShowModal(false);
            queryClient.invalidateQueries({ queryKey: ['inventory-recipes'] });
          }}
        />
      )}
    </div>
  );
}

function RecipeModal({ recipe, products, onClose, onSaved }: { recipe: Recipe | null; products: Product[]; onClose: () => void; onSaved: () => void }) {
  const isEdit = Boolean(recipe);
  const [productId, setProductId] = useState(recipe?.productId ?? '');
  const [name, setName] = useState(recipe?.name ?? '');
  const [description, setDescription] = useState(recipe?.description ?? '');
  const [items, setItems] = useState<{ ingredientProductId: string; quantity: string }[]>(
    recipe ? recipe.items.map((i) => ({ ingredientProductId: i.ingredientProductId, quantity: String(i.quantity) })) : [{ ingredientProductId: '', quantity: '1' }]
  );

  const mutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      recipe
        ? apiFetch(`/api/inventory/recipes/${recipe.id}`, { method: 'PATCH', body: JSON.stringify(payload) })
        : apiFetch('/api/inventory/recipes', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: onSaved
  });

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const payload: Record<string, unknown> = {
      name: name.trim() || undefined,
      description: description.trim() || null,
      items: items
        .filter((i) => i.ingredientProductId)
        .map((i) => ({ ingredientProductId: i.ingredientProductId, quantity: Number(i.quantity) || 0 }))
    };
    if (!isEdit) payload.productId = productId;
    mutation.mutate(payload);
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
      <form onSubmit={onSubmit} className="w-full max-w-xl bg-white rounded-2xl shadow-xl border border-slate-200 p-6 space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-slate-900">{isEdit ? 'Edit Recipe' : 'New Recipe'}</h2>
          <button type="button" onClick={onClose} className="text-sm text-slate-500">Close</button>
        </div>

        {!isEdit && (
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Menu item / product</label>
            <select required value={productId} onChange={(e) => setProductId(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white">
              <option value="">Select product…</option>
              {products.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.sku})</option>)}
            </select>
          </div>
        )}

        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Recipe name</label>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Optional — defaults to product name Recipe" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Description</label>
          <input value={description} onChange={(e) => setDescription(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
        </div>

        <div className="space-y-2">
          <div className="text-xs font-medium text-slate-600">Ingredients (quantity in ingredient stock unit)</div>
          {items.map((item, idx) => (
            <div key={idx} className="grid gap-2 sm:grid-cols-[2fr_1fr_auto] items-end">
              <select
                required
                value={item.ingredientProductId}
                onChange={(e) => setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, ingredientProductId: e.target.value } : it)))}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
              >
                <option value="">Select ingredient…</option>
                {products.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.stockUnitCode ?? '?'})</option>)}
              </select>
              <input
                type="number"
                step="0.001"
                min="0.001"
                required
                value={item.quantity}
                onChange={(e) => setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, quantity: e.target.value } : it)))}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <button type="button" onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))} className="pb-2 text-slate-400 hover:text-red-600">
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
          <button type="button" onClick={() => setItems((prev) => [...prev, { ingredientProductId: '', quantity: '1' }])} className="inline-flex items-center gap-1 text-xs font-medium text-teal-700">
            <Plus className="h-3.5 w-3.5" /> Add ingredient
          </button>
        </div>

        {mutation.isError && <div className="text-sm text-red-600">{(mutation.error as Error).message}</div>}

        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-lg border border-slate-300 px-4 py-2 text-sm">Cancel</button>
          <button type="submit" disabled={mutation.isPending} className="rounded-lg bg-slate-900 text-white text-sm font-medium px-4 py-2">
            {mutation.isPending ? 'Saving…' : isEdit ? 'Save Recipe' : 'Create Recipe'}
          </button>
        </div>
      </form>
    </div>
  );
}