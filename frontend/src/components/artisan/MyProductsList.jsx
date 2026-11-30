import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { CRAFT_CATEGORIES } from '../../constants/categories';
import { Sparkles, Plus, Search, Layers, ChevronRight, Clock, CheckCircle, AlertCircle, XCircle } from 'lucide-react';
import { PRODUCT_STATUSES } from '../../services/mockData';

// Status badge configuration
const STATUS_CONFIG = {
  [PRODUCT_STATUSES.PUBLISHED]: { label: 'प्रकाशित', color: '#10B981', bg: '#D1FAE5', icon: CheckCircle },
  [PRODUCT_STATUSES.READY]: { label: 'तैयार (अप्रकाशित)', color: '#F59E0B', bg: '#FEF3C7', icon: CheckCircle },
  [PRODUCT_STATUSES.PROCESSING]: { label: 'प्रसंस्करण में', color: '#6366F1', bg: '#EEF2FF', icon: Clock },
  [PRODUCT_STATUSES.DRAFT]: { label: 'ड्राफ्ट', color: '#9CA3AF', bg: '#F3F4F6', icon: Clock },
  [PRODUCT_STATUSES.FAILED]: { label: 'विफल', color: '#EF4444', bg: '#FEE2E2', icon: XCircle },
};

function StatusBadge({ status }) {
  const cfg = STATUS_CONFIG[status] || STATUS_CONFIG[PRODUCT_STATUSES.DRAFT];
  const Icon = cfg.icon;
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: '4px',
      background: cfg.bg, color: cfg.color,
      padding: '2px 8px', borderRadius: '999px',
      fontSize: '0.68rem', fontWeight: 700
    }}>
      <Icon size={10} />
      {cfg.label}
    </span>
  );
}

export default function MyProductsList() {
  const { products, artisanProfile, navigateTo, t } = useApp();
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showDrafts, setShowDrafts] = useState(false);

  const myProducts = products.filter(p => !p.artisan_id || p.artisan_id === artisanProfile.id);

  // Separate published/ready products from drafts/processing
  const publishedProducts = myProducts.filter(p =>
    p.status === PRODUCT_STATUSES.PUBLISHED || p.status === PRODUCT_STATUSES.READY
  );
  const draftProducts = myProducts.filter(p =>
    p.status === PRODUCT_STATUSES.DRAFT || p.status === PRODUCT_STATUSES.PROCESSING || p.status === PRODUCT_STATUSES.FAILED
  );

  // Filter within the active view
  const sourceList = showDrafts ? draftProducts : publishedProducts;
  const filtered = sourceList.filter(p => {
    const matchesCat = selectedCategory === 'all' || p.category?.toLowerCase() === selectedCategory.toLowerCase();
    const matchesSearch = !searchQuery ||
      p.title?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.description_english?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.description_hindi?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.material?.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesCat && matchesSearch;
  });

  return (
    <div>
      <div className="section-header-row" style={{ marginBottom: '16px' }}>
        <div>
          <h2 className="section-title" style={{ fontSize: '1.4rem' }}>{t('myProducts')}</h2>
          <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
            {publishedProducts.length} प्रकाशित · {draftProducts.length} ड्राफ्ट / प्रोसेसिंग
          </p>
        </div>

        <button
          onClick={() => navigateTo('add-wizard')}
          className="pill-btn"
          style={{ background: 'var(--vk-green)', color: '#FFFFFF', borderColor: 'var(--vk-green)', padding: '8px 14px' }}
        >
          <Plus size={16} strokeWidth={3} />
          <span>नया जोड़ें</span>
        </button>
      </div>

      {/* Published / Drafts Tab Toggle */}
      <div style={{ display: 'flex', background: 'var(--primary-100)', padding: '4px', borderRadius: '14px', marginBottom: '14px' }}>
        <button
          onClick={() => setShowDrafts(false)}
          style={{
            flex: 1, padding: '7px 10px', borderRadius: '10px', fontSize: '0.8rem', fontWeight: 700,
            background: !showDrafts ? '#FFFFFF' : 'transparent',
            color: !showDrafts ? 'var(--primary-800)' : 'var(--text-muted)',
          }}
        >
          प्रकाशित ({publishedProducts.length})
        </button>
        <button
          onClick={() => setShowDrafts(true)}
          style={{
            flex: 1, padding: '7px 10px', borderRadius: '10px', fontSize: '0.8rem', fontWeight: 700,
            background: showDrafts ? '#FFFFFF' : 'transparent',
            color: showDrafts ? 'var(--primary-800)' : 'var(--text-muted)',
          }}
        >
          ड्राफ्ट / प्रोसेसिंग ({draftProducts.length})
        </button>
      </div>

      {/* Search Bar */}
      <div className="search-bar-wrapper">
        <Search size={18} className="search-icon-pos" />
        <input
          type="text"
          className="search-input"
          placeholder="शिल्प या सामग्री खोजें..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
        />
      </div>

      {/* Category Pills */}
      <div className="category-filter-scroll">
        {CRAFT_CATEGORIES.map((cat) => (
          <button
            key={cat.id}
            className={`category-chip ${selectedCategory === cat.id ? 'active' : ''}`}
            onClick={() => setSelectedCategory(cat.id)}
          >
            <span>{cat.nameHi}</span>
          </button>
        ))}
      </div>

      {/* Products Grid */}
      {filtered.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '40px 16px', background: 'var(--vk-surface)', borderRadius: '8px', border: '1px solid var(--vk-hairline)' }}>
          <div style={{ width: 50, height: 50, borderRadius: '50%', background: 'var(--vk-green-wash)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', color: 'var(--vk-green)', marginBottom: '12px' }}>
            <Layers size={24} />
          </div>
          <h3 style={{ fontSize: '1.05rem', fontWeight: 700, marginBottom: '6px', fontFamily: 'var(--font-display)' }}>
            {showDrafts ? 'कोई ड्राफ्ट नहीं मिला' : 'कोई प्रकाशित शिल्प नहीं मिला'}
          </h3>
          <p style={{ fontSize: '0.82rem', color: 'var(--vk-ink-soft)', marginBottom: '16px' }}>
            {showDrafts
              ? 'कोई भी ड्राफ्ट / प्रोसेसिंग उत्पाद नहीं है।'
              : 'अपने हस्तनिर्मित उत्पाद को कैटलॉग करने के लिए नीचे बटन दबाएं'}
          </p>
          {!showDrafts && (
            <button className="btn-primary-large" onClick={() => navigateTo('add-wizard')}>
              <Plus size={18} />
              <span>पहला शिल्प जोड़ें</span>
            </button>
          )}
        </div>
      ) : (
        <div className="products-grid">
          {filtered.map((product) => (
            <div
              key={product.id}
              className="artisan-product-card"
              onClick={() => navigateTo('product-detail', product.id)}
            >
              <div className="product-img-wrapper">
                <img
                  src={product.enhanced_image_url || product.image_url}
                  alt={product.title}
                  className="product-img"
                />
                {product.enhanced_image_url && product.enhanced_image_url !== product.image_url && (
                  <span className="badge-ai-enhanced">
                    <Sparkles size={12} />
                    <span>AI Enhanced</span>
                  </span>
                )}
                <span className="badge-category">{product.category}</span>
              </div>

              <div className="product-card-body">
                {/* Status badge */}
                <div style={{ marginBottom: '4px' }}>
                  <StatusBadge status={product.status} />
                </div>
                <h4 className="product-card-title">{product.title}</h4>
                {product.description_hindi && (
                  <p className="product-card-hindi">{product.description_hindi}</p>
                )}

                <div className="product-card-footer">
                  <div className="price-tag-wrap">
                    <span className="price-label">{t('suggestedPrice')}</span>
                    <span className="price-value">
                      ₹{product.suggested_price_min || '—'} - ₹{product.suggested_price_max || '—'}
                    </span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '4px', color: 'var(--vk-green)', fontWeight: 700, fontSize: '0.82rem' }}>
                    <span>विवरण</span>
                    <ChevronRight size={16} />
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}