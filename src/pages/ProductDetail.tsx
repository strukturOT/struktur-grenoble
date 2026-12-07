import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Check, ShoppingBag } from 'lucide-react';
import { motion, useReducedMotion } from 'framer-motion';
import { useCart } from '../cart/CartProvider';
import TextReveal from '../components/TextReveal';
import { useProduct } from '../hooks/useProducts';
import { usePurchasesEnabled } from '../hooks/usePurchasesEnabled';
import { productPricing, variantPricing } from '../lib/promotions.mjs';
import PriceDisplay from '../components/PriceDisplay';
import { isSupabaseConfigured } from '../lib/supabase';
import Seo from '../components/Seo';
import { breadcrumbJsonLd, productJsonLd, productSeoDescription } from '../lib/productSeo';
import { SITE_URL } from '../lib/site';

const ProductDetail = () => {
  const { slug } = useParams();
  const { product, loading, error } = useProduct(slug);
  const { addLine } = useCart();
  const { enabled: purchasesEnabled, notice } = usePurchasesEnabled();
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedVariantId = searchParams.get('variante');
  const [selectedColorway, setSelectedColorway] = useState<string | null>(null);
  const [wasAdded, setWasAdded] = useState(false);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    setSelectedColorway(null);
    setWasAdded(false);
  }, [slug]);

  if (loading) return <div className="min-h-screen px-6 pb-24 pt-32 md:px-12 md:pt-40"><div className="mx-auto max-w-7xl animate-pulse bg-theme-surface" style={{ aspectRatio: '4 / 3' }} /></div>;

  if (!product) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center px-6 pb-24 pt-32 text-center">
        <Seo title="Produit introuvable | STRUKTUR Grenoble" description="Cette fiche produit n’est pas disponible." path={`/produit/${slug || ''}`} noIndex />
        <h1 className="font-display text-3xl">{error ? 'Produit indisponible' : 'Produit introuvable'}</h1>
        <p className="mt-3 max-w-md text-sm font-light text-theme-ink/60">{isSupabaseConfigured ? 'Cette pièce n’est plus disponible dans la boutique en ligne.' : 'Le catalogue sera disponible après la configuration de la boutique.'}</p>
        <Link to="/boutique" className="mt-8 border-b border-struktur-orange pb-1 text-sm uppercase tracking-[0.06em] text-struktur-orange transition-colors hover:border-theme-ink hover:text-theme-ink">Retour à la boutique</Link>
      </div>
    );
  }

  const colorways = [...new Set(product.variants.map((variant) => variant.attributes.colorway).filter((colorway): colorway is string => Boolean(colorway)))];
  const hasColorways = product.brand?.toLowerCase() === 'saucony' && colorways.length > 0;
  const linkedVariant = product.variants.find((variant) => variant.id === selectedVariantId);
  const linkedColorway = linkedVariant?.attributes.colorway;
  const firstAvailableColorway = productPricing(product).variant?.attributes.colorway;
  const currentColorway = hasColorways ? (linkedColorway && colorways.includes(linkedColorway) ? linkedColorway : selectedColorway && colorways.includes(selectedColorway) ? selectedColorway : firstAvailableColorway || colorways[0]) : null;
  const colorVariants = hasColorways ? product.variants.filter((variant) => variant.attributes.colorway === currentColorway) : product.variants;
  const selectedVariant = colorVariants.find((variant) => variant.id === selectedVariantId);
  const manufacturerReferences = [...new Set((selectedVariant ? [selectedVariant] : colorVariants)
    .map((variant) => variant.attributes.manufacturer_reference).filter(Boolean))];
  const visibleImages = hasColorways ? product.images.filter((image) => image.colorway === currentColorway) : product.images;
  const pricing = selectedVariant ? variantPricing(product, selectedVariant) : productPricing({ ...product, variants: colorVariants });
  const chosenPrice = pricing.priceCents;
  const isAvailable = (selectedVariant?.stockQuantity ?? 0) > 0 && chosenPrice > 0;
  const hasAvailableSizes = colorVariants.some((variant) => variant.stockQuantity > 0 && (variant.priceCents ?? product.priceCents) > 0);
  const isFootwear = /^(saucony|sorel)$/i.test(product.brand || '');
  const hasFormats = product.variants.length > 0 && product.variants.every((variant) => variant.attributes.color_not_applicable === true);
  const productUrl = `${SITE_URL}/produit/${product.slug}`;
  const chooseVariant = (variantId: string | null) => {
    const next = new URLSearchParams(searchParams);
    if (variantId) next.set('variante', variantId);
    else next.delete('variante');
    setSearchParams(next, { replace: true, preventScrollReset: true });
    setWasAdded(false);
  };

  const handleAddToCart = () => {
    if (!purchasesEnabled || !selectedVariant || !isAvailable) return;
    const selectedImage = visibleImages[0] ?? product.images[0];
    const variantName = hasColorways ? `${currentColorway} · EU ${selectedVariant.name || selectedVariant.attributes.size || ''}` : selectedVariant.name;
    addLine({ variantId: selectedVariant.id, productId: product.id, name: product.name, brand: product.brand, variantName, imageUrl: selectedImage?.imageUrl ?? null, priceCents: chosenPrice, originalPriceCents: pricing.originalPriceCents, promotionPercentage: pricing.percentage, currency: product.currency });
    setWasAdded(true);
  };

  return (
    <div className="mx-auto min-h-screen max-w-7xl px-6 pb-24 pt-28 md:px-12 md:pb-32 md:pt-36">
      <Seo title={product.seoTitle?.trim() || `${product.name}${product.brand ? ` par ${product.brand}` : ''} | STRUKTUR`} description={productSeoDescription(product)} path={`/produit/${product.slug}`} image={visibleImages[0]?.imageUrl ?? product.images[0]?.imageUrl} type="product" noIndex={product.slug.toLowerCase().startsWith('test-')} jsonLd={[productJsonLd(product, SITE_URL), breadcrumbJsonLd([{ name: 'Accueil', url: SITE_URL }, { name: 'Boutique', url: `${SITE_URL}/boutique` }, { name: product.name, url: productUrl }])]} />
      <nav aria-label="Fil d’Ariane" className="mb-7 flex flex-wrap items-center gap-2 text-xs text-theme-ink/60"><Link to="/" className="hover:text-struktur-orange">Accueil</Link><span aria-hidden="true">/</span><Link to="/boutique" className="hover:text-struktur-orange">Boutique</Link>{product.category && <><span aria-hidden="true">/</span><Link to={`/categorie/${product.category.slug}`} className="hover:text-struktur-orange">{product.category.name}</Link></>}<span aria-hidden="true">/</span><span aria-current="page">{product.name}</span></nav>
      <div className="grid grid-cols-1 gap-10 md:grid-cols-12 md:gap-16">
        <div className="min-w-0 md:col-span-7"><div role="region" aria-label="Photos du produit" tabIndex={0} className="capsule-rail flex snap-x snap-mandatory gap-3 overflow-x-auto md:grid md:gap-6 md:overflow-visible">{visibleImages.length > 0 ? visibleImages.map((image, index) => <motion.div key={image.id} initial={reduceMotion ? false : { opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }} className={`w-full shrink-0 snap-start overflow-hidden bg-white ${isFootwear ? 'aspect-square' : 'aspect-[4/5]'}`}><img src={image.imageUrl} alt={image.altText || `${product.name}, vue ${index + 1}`} width={1000} height={isFootwear ? 1000 : 1250} fetchPriority={index === 0 ? 'high' : 'low'} loading={index === 0 ? 'eager' : 'lazy'} decoding="async" className="h-full w-full object-contain" /></motion.div>) : <div className="flex aspect-[4/5] items-end bg-theme-surface p-6 text-xs text-theme-ink/50">Visuel à venir</div>}</div>{visibleImages.length > 1 && <p className="mt-3 text-xs text-theme-ink/60 md:hidden">Glisser pour voir les photos</p>}</div>
        <div className="min-w-0 md:col-span-5"><div className="md:sticky md:top-28 md:max-h-[calc(100dvh-8rem)] md:overflow-y-auto md:pr-2">
          {product.brand && <TextReveal text={product.brand} className="mb-2 text-xs font-semibold uppercase tracking-[0.06em] text-struktur-orange" />}
          <TextReveal as="h1" text={product.name} className="text-3xl font-display leading-[1.08] md:text-4xl" delay={0.08} />
          {manufacturerReferences.length === 1 && <p className="mt-3 text-xs text-theme-ink/55">Référence fabricant : {manufacturerReferences[0]}</p>}
          <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.25 }} className="mt-5 text-xl font-light md:text-2xl"><PriceDisplay {...pricing} currency={product.currency} badge /></motion.p>
          {product.description && <p className="mt-8 max-w-lg text-base font-light leading-relaxed text-theme-ink/65">{product.description}</p>}
          {hasColorways && <section className="mt-9" aria-label="Choix du coloris"><div className="mb-4 flex items-end justify-between gap-4"><p className="text-xs font-medium uppercase tracking-[0.06em]">Choisir un coloris</p><p className="text-[10px] uppercase tracking-[0.06em] text-theme-ink/55">{currentColorway}</p></div><div className="grid grid-cols-3 gap-2 sm:grid-cols-4">{colorways.map((colorway) => { const swatchImage = product.images.find((image) => image.colorway === colorway); const active = colorway === currentColorway; return <button type="button" key={colorway} aria-label={`Choisir le coloris ${colorway}`} aria-pressed={active} onClick={() => { setSelectedColorway(colorway); chooseVariant(null); }} className={`group overflow-hidden border text-left transition-colors ${active ? 'border-theme-ink ring-1 ring-theme-ink' : 'border-theme-ink/15 hover:border-theme-ink/55'}`}><span className="block aspect-[1.35] bg-theme-surface p-1.5"><img src={swatchImage?.imageUrl} alt="" className="h-full w-full object-contain mix-blend-multiply transition-transform duration-300 group-hover:scale-105" loading="lazy" /></span><span className="block px-2 py-2 text-[10px] leading-tight text-theme-ink/70">{colorway}</span></button>; })}</div></section>}
          <div className="mt-8 border-y border-theme-ink/10 py-6"><div className="mb-4 flex items-end justify-between"><p className="text-xs font-medium uppercase tracking-[0.06em]">{hasFormats ? 'Choisir un format' : 'Choisir une taille'}</p><p className="text-[10px] uppercase tracking-[0.06em] text-theme-ink/45">Stock en direct</p></div><div className="grid grid-cols-4 gap-2">{colorVariants.map((variant) => { const active = selectedVariant?.id === variant.id; const soldOut = variant.stockQuantity < 1; return <button type="button" key={variant.id} disabled={soldOut} aria-pressed={active} aria-label={`${hasColorways ? 'Pointure EU' : hasFormats ? 'Format' : 'Taille'} ${variant.attributes.size || variant.name || variant.sku}${soldOut ? ' — indisponible' : ''}`} onClick={() => chooseVariant(variant.id)} className={`min-h-12 border px-2 text-xs transition-colors ${active ? 'border-theme-ink bg-theme-ink text-theme-canvas' : 'border-theme-ink/20 hover:border-theme-ink/60'} ${soldOut ? 'cursor-not-allowed opacity-40 line-through' : ''}`}>{hasColorways ? `EU ${variant.attributes.size || variant.name}` : variant.name || variant.sku}</button>; })}</div>{hasColorways && colorVariants.every((variant) => variant.stockQuantity < 1) && <p className="mt-3 text-xs text-theme-ink/50">Aucune taille disponible dans ce coloris pour le moment.</p>}</div>
          {purchasesEnabled ? <>
            <button type="button" disabled={!isAvailable || !selectedVariant} onClick={handleAddToCart} className={`mt-6 flex w-full items-center justify-center gap-3 py-5 text-xs font-medium uppercase tracking-[0.06em] transition-colors ${isAvailable ? wasAdded ? 'bg-theme-ink text-theme-canvas' : 'bg-struktur-orange text-white hover:bg-[#ff5511]' : 'cursor-not-allowed bg-theme-ink/10 text-theme-ink/50'}`}>{wasAdded ? <Check size={16} /> : <ShoppingBag size={16} />}{!hasAvailableSizes ? 'Indisponible' : !selectedVariant ? hasFormats ? 'Choisir un format' : 'Choisir une taille' : wasAdded ? 'Ajouté au panier' : 'Ajouter au panier'}</button>
            {wasAdded && <Link to="/panier" className="mt-4 block py-2 text-center text-sm underline underline-offset-4">Voir mon panier</Link>}
          </> : <p role="status" className="mt-6 border-l-2 border-struktur-orange pl-3 text-sm text-theme-ink/70">{notice}</p>}
        </div></div>
      </div>
    </div>
  );
};

export default ProductDetail;
