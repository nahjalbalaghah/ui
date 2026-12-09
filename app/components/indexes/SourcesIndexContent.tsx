'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { X, ScrollText, Scroll, Mail, MessageSquare, BookOpen, ArrowRight } from 'lucide-react';
import { GlossaryEntry, glossaryEntriesApi, postsApi } from '@/api';
import Button from '@/app/components/button';
import Input from '@/app/components/input';

type ContentKind = 'Oration' | 'Letter' | 'Saying';

const KINDS: {
    kind: ContentKind;
    prefix: string;
    route: 'orations' | 'letters' | 'sayings';
    title: string;
    subtitle: string;
    icon: React.ElementType;
}[] = [
    { kind: 'Oration', prefix: '1', route: 'orations', title: 'Orations', subtitle: 'Khuṭab', icon: Scroll },
    { kind: 'Letter', prefix: '2', route: 'letters', title: 'Letters', subtitle: 'Rasāʾil', icon: Mail },
    { kind: 'Saying', prefix: '3', route: 'sayings', title: 'Sayings', subtitle: 'Ḥikam', icon: MessageSquare },
];

const KIND_BY_PREFIX: Record<string, ContentKind> = { '1': 'Oration', '2': 'Letter', '3': 'Saying' };

interface ItemSource {
    entry: GlossaryEntry;
    /** Paragraph numbers the source is attached to; empty when it is attached to the whole text. */
    paragraphs: string[];
}

interface SourceItem {
    kind: ContentKind;
    /** Full sermon number, e.g. "1.12" */
    sermonNumber: string;
    postId?: number;
    sources: Map<number, ItemSource>;
}

/** "1.12.3" -> "1.12" */
const toSermonNumber = (num: string) => num.split('.').slice(0, 2).join('.');
/** "1.12" -> "12" */
const toDisplayNumber = (num: string) => num.split('.').slice(1).join('.');

const compareNumbers = (a: string, b: string) => {
    const pa = a.split('.').map(Number);
    const pb = b.split('.').map(Number);
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
        const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
        if (diff !== 0) return diff;
    }
    return 0;
};

function buildItems(entries: GlossaryEntry[]): SourceItem[] {
    const items = new Map<string, SourceItem>();

    const getItem = (kind: ContentKind, sermonNumber: string) => {
        const key = `${kind}:${sermonNumber}`;
        let item = items.get(key);
        if (!item) {
            item = { kind, sermonNumber, sources: new Map() };
            items.set(key, item);
        }
        return item;
    };

    const getSource = (item: SourceItem, entry: GlossaryEntry) => {
        let source = item.sources.get(entry.id);
        if (!source) {
            source = { entry, paragraphs: [] };
            item.sources.set(entry.id, source);
        }
        return source;
    };

    for (const entry of entries) {
        for (const post of entry.posts || []) {
            if (!post.sermonNumber) continue;
            const kind = (post.type as ContentKind) || KIND_BY_PREFIX[post.sermonNumber.split('.')[0]];
            if (!kind) continue;
            const item = getItem(kind, toSermonNumber(post.sermonNumber));
            if (!item.postId) item.postId = post.id;
            getSource(item, entry);
        }

        for (const paragraph of entry.paragraphs || []) {
            if (!paragraph.number) continue;
            const kind = KIND_BY_PREFIX[paragraph.number.split('.')[0]];
            if (!kind) continue;
            const item = getItem(kind, toSermonNumber(paragraph.number));
            const source = getSource(item, entry);
            if (!source.paragraphs.includes(paragraph.number)) source.paragraphs.push(paragraph.number);
        }
    }

    return Array.from(items.values()).sort((a, b) => compareNumbers(a.sermonNumber, b.sermonNumber));
}

/** Sources attached only to paragraphs don't carry a post id; look those posts up so the item can link to its text. */
async function resolveMissingPostIds(items: SourceItem[]) {
    await Promise.all(
        KINDS.map(async ({ kind }) => {
            const missing = items.filter(i => i.kind === kind && !i.postId);
            if (missing.length === 0) return;
            try {
                const res = await postsApi.getPosts({
                    filters: { type: kind, sermonNumber: missing.map(i => i.sermonNumber) },
                    pageSize: Math.max(50, missing.length * 3),
                    populate: [],
                });
                for (const post of res.data || []) {
                    const item = missing.find(i => i.sermonNumber === post.sermonNumber);
                    if (item && !item.postId) item.postId = post.id;
                }
            } catch (err) {
                console.error(`Failed to resolve ${kind} posts for sources`, err);
            }
        })
    );
}

export default function SourcesIndexContent() {
    const [items, setItems] = useState<SourceItem[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [search, setSearch] = useState('');
    const [kindFilter, setKindFilter] = useState<ContentKind | 'All'>('All');

    useEffect(() => {
        const load = async () => {
            setLoading(true);
            setError(null);
            try {
                const entries = await glossaryEntriesApi.getAllSourceEntries();
                const built = buildItems(entries);
                await resolveMissingPostIds(built);
                setItems(built);
            } catch (err) {
                console.error('Error fetching sources:', err);
                setError('Failed to load sources. Please try again later.');
            } finally {
                setLoading(false);
            }
        };
        load();
    }, []);

    const filteredItems = useMemo(() => {
        const q = search.trim().toLowerCase();
        return items
            .filter(item => kindFilter === 'All' || item.kind === kindFilter)
            .map(item => {
                if (!q) return item;
                const displayNumber = toDisplayNumber(item.sermonNumber);
                const matchesNumber =
                    displayNumber === q ||
                    item.sermonNumber === q ||
                    `${item.kind} ${displayNumber}`.toLowerCase() === q;
                if (matchesNumber) return item;
                const sources = new Map(
                    Array.from(item.sources).filter(([, { entry }]) =>
                        [entry.word, entry.author, entry.title, entry.volumepage]
                            .some(v => v && v.toLowerCase().includes(q))
                    )
                );
                return sources.size > 0 ? { ...item, sources } : null;
            })
            .filter((item): item is SourceItem => item !== null);
    }, [items, search, kindFilter]);

    const totalSources = useMemo(
        () => new Set(items.flatMap(i => Array.from(i.sources.keys()))).size,
        [items]
    );

    const hasActiveFilters = search !== '' || kindFilter !== 'All';

    return (
        <div className="min-h-screen bg-gray-50">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
                <div className="mb-8">
                    <h1 className="text-4xl font-bold text-gray-900 mb-3">Index of Sources</h1>
                    <p className="text-lg text-gray-600">
                        Every historical source and reference recorded for each oration (khuṭba), letter (risāla), and saying (ḥikma) of Nahj al-Balaghah.
                    </p>
                </div>

                <div className="bg-white rounded-xl border border-gray-200 p-6 mb-6">
                    <div className="flex items-center justify-between mb-4">
                        <h2 className="text-lg font-bold text-gray-800">Filters</h2>
                        {hasActiveFilters && (
                            <Button
                                onClick={() => { setSearch(''); setKindFilter('All'); }}
                                variant='danger'
                                icon={<X className="w-4 h-4" />}
                            >
                                Clear Filters
                            </Button>
                        )}
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-end">
                        <Input
                            label="Search Source, Author, Book, or Number"
                            placeholder="Search..."
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            className='h-9.5'
                        />
                        <div className="flex flex-wrap gap-2">
                            {(['All', ...KINDS.map(k => k.kind)] as const).map(kind => (
                                <button
                                    key={kind}
                                    type="button"
                                    onClick={() => setKindFilter(kind)}
                                    className={`cursor-pointer px-4 py-2 rounded-full text-sm font-semibold border transition-colors ${kindFilter === kind
                                        ? 'bg-[#43896B] text-white border-[#43896B]'
                                        : 'bg-white text-[#43896B] border-[#43896B] hover:bg-[#43896B]/10'
                                        }`}
                                >
                                    {kind === 'All' ? 'All' : KINDS.find(k => k.kind === kind)!.title}
                                </button>
                            ))}
                        </div>
                    </div>
                </div>

                {loading ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        {[...Array(4)].map((_, i) => (
                            <div key={i} className="bg-white rounded-2xl p-6 shadow-lg border border-white/50 animate-pulse">
                                <div className="h-6 bg-gray-200 rounded w-40 mb-4"></div>
                                <div className="h-4 bg-gray-200 rounded w-full mb-2"></div>
                                <div className="h-4 bg-gray-200 rounded w-2/3"></div>
                            </div>
                        ))}
                    </div>
                ) : error ? (
                    <div className="bg-red-50 border border-red-200 rounded-lg p-6 text-center">
                        <p className="text-red-600 font-medium">{error}</p>
                    </div>
                ) : filteredItems.length === 0 ? (
                    <div className="bg-white rounded-xl border border-gray-200 p-12 text-center">
                        <BookOpen className="w-16 h-16 text-gray-400 mx-auto mb-4" />
                        <p className="text-gray-600 font-medium text-lg">No sources found</p>
                        <p className="text-gray-500 text-sm mt-2">Try adjusting your search criteria</p>
                    </div>
                ) : (
                    <>
                        <p className="text-sm text-gray-600 mb-6">
                            <span className="font-semibold text-gray-900">{totalSources}</span> sources across{' '}
                            <span className="font-semibold text-gray-900">{items.length}</span> texts
                        </p>
                        {KINDS.filter(k => kindFilter === 'All' || k.kind === kindFilter).map(({ kind, route, title, subtitle, icon: Icon }) => {
                            const group = filteredItems.filter(i => i.kind === kind);
                            if (group.length === 0) return null;
                            return (
                                <section key={kind} className="mb-10">
                                    <div className="flex items-center gap-3 mb-4">
                                        <div className="w-10 h-10 bg-[#43896B]/10 rounded-xl flex items-center justify-center">
                                            <Icon className="w-5 h-5 text-[#43896B]" />
                                        </div>
                                        <h2 className="text-2xl font-bold text-gray-900">
                                            {title} <span className="text-[#43896B] font-semibold text-lg">({subtitle})</span>
                                        </h2>
                                        <span className="text-sm text-gray-500">{group.length}</span>
                                    </div>
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                        {group.map(item => (
                                            <SourceItemCard key={`${kind}:${item.sermonNumber}`} item={item} route={route} />
                                        ))}
                                    </div>
                                </section>
                            );
                        })}
                    </>
                )}
            </div>
        </div>
    );
}

function SourceItemCard({ item, route }: { item: SourceItem; route: string }) {
    const sourcesHref = item.postId
        ? `/content/details/${route}/${item.postId}/sources?num=${item.sermonNumber}`
        : undefined;
    const sources = Array.from(item.sources.values());

    return (
        <div className="bg-white/60 backdrop-blur-sm rounded-2xl p-6 shadow-lg border border-white/50 hover:shadow-xl hover:bg-white/80 transition-all duration-300 flex flex-col">
            <div className="flex items-start gap-4 mb-4">
                <div className="w-12 h-12 bg-[#43896B]/10 rounded-xl flex items-center justify-center shrink-0">
                    <ScrollText className="w-6 h-6 text-[#43896B]" />
                </div>
                <div className="flex-1">
                    <h3 className="font-bold text-gray-800 text-lg">
                        {item.kind} {toDisplayNumber(item.sermonNumber)}
                    </h3>
                    <p className="text-sm text-gray-500">
                        {sources.length} {sources.length === 1 ? 'source' : 'sources'}
                    </p>
                </div>
            </div>

            <ul className="space-y-3 mb-6" dir="rtl">
                {sources.map(({ entry, paragraphs }) => {
                    const href = item.postId
                        ? `/content/details/${route}/${item.postId}/sources/${entry.documentId || entry.id}`
                        : undefined;
                    const label = (
                        <span className="font-taha text-[#43896B] font-medium">{entry.word}</span>
                    );
                    return (
                        <li key={entry.id} className="flex items-start gap-2">
                            <div className="w-1.5 h-1.5 rounded-full bg-[#43896B] mt-2.5 shrink-0"></div>
                            <div className="flex-1">
                                {href ? (
                                    <Link href={href} className="hover:text-[#367556] hover:underline">{label}</Link>
                                ) : label}
                                {(entry.author || entry.title || entry.volumepage) && (
                                    <div className="font-taha text-sm text-gray-600">
                                        {[entry.author, entry.title, entry.volumepage].filter(Boolean).join(' · ')}
                                    </div>
                                )}
                                {paragraphs.length > 0 && (
                                    <div className="text-xs text-gray-500 mt-1" dir="ltr">
                                        {paragraphs.length === 1 ? 'Paragraph ' : 'Paragraphs '}
                                        {paragraphs.sort(compareNumbers).map(toDisplayNumber).join(', ')}
                                    </div>
                                )}
                            </div>
                        </li>
                    );
                })}
            </ul>

            {sourcesHref && (
                <div className="mt-auto">
                    <Link href={sourcesHref}>
                        <Button variant='outlined' className="w-full">
                            <span className="flex items-center justify-center gap-2">
                                View Sources
                                <ArrowRight className="w-4 h-4" />
                            </span>
                        </Button>
                    </Link>
                </div>
            )}
        </div>
    );
}
