import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Callout, Caption, ChoiceRow, Closing, FileButton, FileCard, Group, Header, TextField } from '@instinct/files';
import { Office3D } from './Office3D';
import { PRODUCT_FILES } from './products.generated';

type Status = 'inbox' | 'doing' | 'review' | 'done';
type Kind = 'lead' | 'work' | 'hunt';
type Stage = 'found' | 'quoted' | 'won';

type Office = {
    id: string;
    name: string;
    kind: Kind;
    ownerId: string;
    desc: string;
    duties: string[];
    accent: string;
    x: number;
    y: number;
    demo: boolean;
    criteria?: string[];
};

type Member = { id: string; name: string; title: string; duty: string; officeId: string; demo: boolean };
type Task = { id: string; title: string; officeId: string; memberId: string; trendById: string; status: Status; spec: string; demo: boolean; blocked?: boolean; blockedWhy?: string; order?: boolean; batch?: string; priority?: number; output?: string; edited?: boolean };
type Handoff = { id: string; task: string; from: string; at: string };
type Lead = { id: string; who: string; need: string; source: string; officeId: string; stage: Stage; lastContact: string; nextAction: string; phone: string; demo: boolean };
// A product the desk is building. Its pictures come from public/products/<id>/ (see products.generated.ts),
// so the cover and the pages can be replaced without touching this file.
type Product = { id: string; officeId: string; title: string; sub: string; specs: string[]; demo: boolean };
type Data = { v: number; offices: Office[]; members: Member[]; tasks: Task[]; handoffs: Handoff[]; leads: Lead[]; products: Product[]; droppedOrders?: string[] };

const STATUS: { value: Status; label: string; hint: string; next: Status | null; nextLabel: string; back: Status | null; backLabel: string }[] = [
    { value: 'inbox', label: 'وارد', hint: 'مستنية حد يبدأها', next: 'doing', nextLabel: 'ابدأ', back: null, backLabel: '' },
    { value: 'doing', label: 'شغال', hint: 'تحت التنفيذ', next: 'review', nextLabel: 'للمراجعة', back: 'inbox', backLabel: 'رجّع' },
    { value: 'review', label: 'مراجعة', hint: 'عند مكتب المراجعة', next: 'done', nextLabel: 'اعتمد', back: 'doing', backLabel: 'رجّع' },
    { value: 'done', label: 'خلص', hint: 'اتسلّم', next: null, nextLabel: '', back: 'review', backLabel: 'رجّع' },
];

const statusMeta = (s: Status) => STATUS.find((x) => x.value === s) ?? STATUS[0];

// What an imported work order may say about its state. Anything else is refused, so a row never
// claims progress nobody reported.
const STATUS_ALIAS: Record<string, Status> = {
    planned: 'inbox', inbox: 'inbox', 'وارد': 'inbox',
    doing: 'doing', 'شغال': 'doing',
    review: 'review', 'مراجعة': 'review',
    done: 'done', 'خلص': 'done',
};

const OFFICES: Office[] = [
    {
        id: 'manager', name: 'مكتب المدير', kind: 'lead', ownerId: 'm-manager', accent: '#7A4A32', x: 50, y: 24, demo: true,
        desc: 'الطلبات الكبيرة بتوصل هنا الأول. المدير بيحدد مين هينفّذ، وبيعتمد آخر نسخة قبل ما تخرج للعميل.',
        duties: ['يستقبل طلبات العملاء ويرتبها بالأولوية', 'يوزّع الشغل على المكاتب ويحدد المواعيد', 'يعتمد التسليم النهائي'],
    },
    {
        id: 'deputy', name: 'مكتب المشرف العام', kind: 'lead', ownerId: 'm-deputy', accent: '#9C6B3F', x: 50, y: 44, demo: true,
        desc: 'اللي بعد المدير على طول. بيتابع المكاتب يوم بيوم وبيحل العوائق قبل ما توصل للمدير.',
        duties: ['متابعة كل مكتب ومعرفة اللي متعطّل', 'يراجع خطة الأسبوع مع المدير', 'يفتح المهام الجديدة ويحدد صاحبها'],
    },
    {
        id: 'social', name: 'مكتب سوشيال ميديا', kind: 'work', ownerId: 'm-social', accent: '#C56B3E', x: 14, y: 64, demo: true,
        desc: 'تصميمات البوستات والريلز والستوري، وكل حاجة بتتنشر على صفحات أثر.',
        duties: ['بوستات وريلز بمقاسات فيسبوك وانستجرام', 'كابشن مع كل تصميم', 'تجهيز الصور للمقاسات المطلوبة'],
    },
    {
        id: 'digital', name: 'مكتب المنتجات الرقمية', kind: 'work', ownerId: 'm-digital', accent: '#2E6E72', x: 38, y: 64, demo: true,
        desc: 'ملفات وقوالب ومذكرات بتتسلّم كملف جاهز، من غير طباعة.',
        duties: ['ملفات PDF وقوالب قابلة للتعديل', 'مذكرات وأوراق عمل للمدرسين', 'تجهيز الملف النهائي بالاسم والغلاف'],
    },
    {
        id: 'books', name: 'مكتب الكشاكيل والتلوين', kind: 'work', ownerId: 'm-books', accent: '#6E8B5A', x: 62, y: 64, demo: true,
        desc: 'الكشاكيل والكراريس وكراسات التلوين، من الغلاف للداخليات لحد ملف المطبعة.',
        duties: ['أغلفة وداخليات الكشاكيل والكراريس', 'كراسات تلوين للأطفال والحضانات', 'ملف طباعة جاهز لكل منتج'],
    },
    {
        id: 'stickers', name: 'مكتب الستيكرز', kind: 'work', ownerId: 'm-stickers', accent: '#B0873A', x: 86, y: 64, demo: true,
        desc: 'ستيكرز المنتجات وستيكرز المدارس بأسماء الفصول والطلبة.',
        duties: ['ستيكرز للمنتجات وعلب التغليف', 'ستيكرز أسماء المدارس والفصول', 'قص وتجهيز الملف للمطبعة'],
    },
    {
        id: 'trends', name: 'مكتب الترندات', kind: 'work', ownerId: 'm-trends', accent: '#A34E5B', x: 14, y: 88, demo: true,
        desc: 'بيدوّر في بنترست والمواقع المشابهة، ويجمّع أفكار ويوزّعها على المكاتب كلها.',
        duties: ['بحث أسبوعي في بنترست والمواقع', 'تجميع أفكار قابلة للتنفيذ', 'توزيع الأفكار على باقي المكاتب'],
    },
    {
        id: 'channels', name: 'مكتب قنوات النشر', kind: 'work', ownerId: 'm-channels', accent: '#5C6B8A', x: 38, y: 88, demo: true,
        desc: 'بيدرس كل منتج يتنشر فين عشان يبيع فعلًا، مش عشان يتنشر وخلاص.',
        duties: ['مقارنة المنصات: انستجرام، تيك توك، فيسبوك، يوتيوب', 'اختيار القناة الأنسب لكل منتج وسببها', 'قياس اللي بيجيب ناس جداد وبيع'],
    },
    {
        id: 'review', name: 'مكتب المراجعة', kind: 'work', ownerId: 'm-review', accent: '#4A5D4E', x: 62, y: 88, demo: true,
        desc: 'آخر محطة قبل التسليم. بيراجع المقاسات والرسومات والمسافات بين السطور على مقاس كل منتج.',
        duties: ['مقاس كل ملف على المقاس المطلوب', 'الرسومات وجودتها ووضوح الكلام', 'المسافات بين السطور والهوامش'],
    },
    {
        id: 'cs', name: 'مكتب خدمة العملاء', kind: 'hunt', ownerId: 'm-cs', accent: '#8E4429', x: 86, y: 88, demo: true,
        desc: 'بيدوّر على الطلب قبل ما حد يطلبه منه. بيلاقي الناس اللي بتسأل عن شغل زي دا في العلن، بيسجّل الليد، وبيوجّهه للمكتب اللي ينفّذ.',
        duties: ['يلاقي الطلبات المكتوبة في الجروبات والتعليقات', 'يسجّل الليد: مين، عايز إيه، جاي من فين', 'يوجّه الليد لمكتب ينفّذه ويتابع الخطوة الجاية'],
    },
    {
        id: 'kdp', name: 'مكتب أمازون KDP', kind: 'work', ownerId: 'm-kdp', accent: '#8A6A8C', x: 62, y: 108, demo: true,
        desc: 'أمازون KDP بتاخد كتب مطبوعة وكيندل، بس مفيش كتب ورقية بالعربي عندهم. يعني الكتاب العربي ينزل كيندل إي بوك بس، والنسخة الورقية العربية لازم تتطبع محليًا. والمكتب بيجهّز الملفات وصفحة البيع.',
        duties: [
            'الكتاب العربي: كيندل إي بوك بس، مفيش ورق عربي على أمازون',
            'النسخة الورقية العربية بتتطبع محليًا، مش على أمازون',
            'لو فيه ورق على أمازون بلغة تانية: الداخلية ٢٤ صفحة على الأقل بمقاس A4 (٨.٢٧ × ١١.٦٩ بوصة) وغلاف كامل منفصل',
            'صفحة البيع: العنوان والوصف والكلمات المفتاحية',
            'التحويل على حساب بنكي مصري بالجنيه، والأرباح بتوصل بعد ٦٠ يوم من آخر الشهر',
        ],
        criteria: [
            'اللغة الأول: العربي كيندل إي بوك بس، وأي كتاب ورقي عربي مرفوض على أمازون',
            'الورق اللي على أمازون لازم يكون بلغة مدعومة غير العربي، و٢٤ صفحة على الأقل، A4 ٨.٢٧ × ١١.٦٩، وغلاف كامل منفصل',
            'صفحة البيع لازم تطابق لغة الكتاب ومحتواه',
        ],
    },
];

const SEED_MEMBERS: Member[] = [
    { id: 'm-manager', name: 'عبدالله', title: 'المدير', duty: 'يستقبل طلبات العملاء ويرتبها بالأولوية ويعتمد التسليم النهائي', officeId: 'manager', demo: true },
    { id: 'm-admin', name: 'نهى', title: 'مساعدة إدارية', duty: 'بتتابع مواعيد التسليم وبتنظّم الطلبات الواردة', officeId: 'manager', demo: true },
    { id: 'm-deputy', name: 'هدى', title: 'المشرف العام', duty: 'بتتابع كل مكتب يوم بيوم وبتفك العوائق قبل ما توصل للمدير', officeId: 'deputy', demo: true },
    { id: 'm-coord', name: 'طارق', title: 'منسّق بين المكاتب', duty: 'بيوصّل الأفكار والمهام بين المكتب وتاني وبيتابع اللي اتأخر', officeId: 'deputy', demo: true },
    { id: 'm-social', name: 'سارة', title: 'مصممة سوشيال ميديا', duty: 'بوستات وريلز بمقاسات فيسبوك وانستجرام', officeId: 'social', demo: true },
    { id: 'm-caption', name: 'أدهم', title: 'كاتب كابشن', duty: 'كابشن عربي مع كل تصميم والهوك في أول سطر', officeId: 'social', demo: true },
    { id: 'm-motion', name: 'لجين', title: 'موشن', duty: 'تحريك الريلز والستوري وتظبيط الصوت', officeId: 'social', demo: true },
    { id: 'm-digital', name: 'يوسف', title: 'منتجات رقمية', duty: 'ملفات PDF وقوالب جاهزة للتسليم أو البيع', officeId: 'digital', demo: true },
    { id: 'm-files', name: 'مازن', title: 'إعداد ملفات', duty: 'تجهيز الملف النهائي بالاسم والغلاف والتقسيم', officeId: 'digital', demo: true },
    { id: 'm-books', name: 'مريم', title: 'كشاكيل وتلوين', duty: 'أغلفة وداخليات الكشاكيل والكراريس', officeId: 'books', demo: true },
    { id: 'm-illust', name: 'رنا', title: 'رسّامة تلوين', duty: 'رسومات كراسات التلوين للأطفال والحضانات', officeId: 'books', demo: true },
    { id: 'm-print', name: 'سيف', title: 'إعداد طباعة', duty: 'ملف طباعة جاهز لكل منتج بمقاسه وحدود القص', officeId: 'books', demo: true },
    { id: 'm-stickers', name: 'كريم', title: 'ستيكرز', duty: 'ستيكرز المنتجات وستيكرز المدارس والفصول', officeId: 'stickers', demo: true },
    { id: 'm-cut', name: 'دينا', title: 'قص وتجهيز', duty: 'ملف القص والتجهيز للمطبعة', officeId: 'stickers', demo: true },
    { id: 'm-trends', name: 'نور', title: 'باحثة ترندات', duty: 'بحث أسبوعي في بنترست وتجميع أفكار قابلة للتنفيذ', officeId: 'trends', demo: true },
    { id: 'm-sort', name: 'آدم', title: 'محلل أفكار', duty: 'بيفرز الأفكار ويوزّعها على المكاتب', officeId: 'trends', demo: true },
    { id: 'm-channels', name: 'فادي', title: 'باحث قنوات النشر', duty: 'بيقارن المنصات ويختار الأنسب لكل منتج وسببها', officeId: 'channels', demo: true },
    { id: 'm-numbers', name: 'سلمى', title: 'تحليل أرقام', duty: 'بتتابع اللي بيجيب ناس جداد وبيع فعلًا', officeId: 'channels', demo: true },
    { id: 'm-review', name: 'عمر', title: 'مراجع جودة', duty: 'المقاسات والرسومات والمسافات بين السطور', officeId: 'review', demo: true },
    { id: 'm-sizes', name: 'هالة', title: 'مراجعة مقاسات', duty: 'مقاس كل ملف على المقاس المطلوب لكل منتج', officeId: 'review', demo: true },
    { id: 'm-proof', name: 'باسم', title: 'مراجعة نصوص', duty: 'المسافات بين السطور والهوامش ووضوح الكلام', officeId: 'review', demo: true },
    { id: 'm-cs', name: 'ياسمين', title: 'مسؤولة خدمة العملاء', duty: 'بتلاقي الطلبات في الجروبات والتعليقات وبتسجّل الليد بمكتبه', officeId: 'cs', demo: true },
    { id: 'm-hunt', name: 'خالد', title: 'باحث طلبات', duty: 'بيدوّر في جروبات المدرسين والأمهات والمكتبات على طلبات شغل', officeId: 'cs', demo: true },
    { id: 'm-follow', name: 'مي', title: 'متابعة عملاء', duty: 'بتتابع الرد والخطوة الجاية لكل ليد لحد ما يتقفل', officeId: 'cs', demo: true },
    { id: 'm-kdp', name: 'زياد', title: 'مسؤول أمازون KDP', duty: 'بيجهّز الكتاب من الداخلية للغلاف، بيرفع الملفات، وبيقرأ تقارير الأرباح', officeId: 'kdp', demo: true },
    { id: 'm-kdpint', name: 'منّة', title: 'إعداد داخلية الكتاب', duty: 'بتظبط الداخلية على ٢٤ صفحة أو أكتر بمقاس A4 وترتيب الصفحات', officeId: 'kdp', demo: true },
    { id: 'm-kdpcover', name: 'حسن', title: 'غلاف وطباعة', duty: 'بيجهّز الغلاف الكامل على مقاس عدد الصفحات والسباين', officeId: 'kdp', demo: true },
];

const SEED_TASKS: Task[] = [
    { id: 't1', title: 'كاروسيل 4 بوستات لمجموعة ذاكرة الأرض', officeId: 'social', memberId: 'm-social', trendById: 'm-trends', status: 'doing', spec: '1080×1350', demo: true },
    { id: 't2', title: 'ملف PDF لمذكرة العربي، 20 صفحة', officeId: 'digital', memberId: 'm-digital', trendById: 'm-trends', status: 'inbox', spec: 'A4', demo: true },
    { id: 't3', title: 'غلاف كشكول 40 ورقة بهوية مستقلة', officeId: 'books', memberId: 'm-books', trendById: 'm-trends', status: 'review', spec: 'غلاف A4', demo: true },
    { id: 't4', title: 'ستيكرز أسماء لفصل 2/1', officeId: 'stickers', memberId: 'm-stickers', trendById: '', status: 'inbox', spec: '5×5 سم', demo: true },
    { id: 't5', title: '25 فكرة ترند لبنترست لشهر ديسمبر', officeId: 'trends', memberId: 'm-trends', trendById: 'm-trends', status: 'doing', spec: 'بحث أفكار', demo: true },
    { id: 't6', title: 'مراجعة مسافات السطور في داخليات ذاكرة الأرض', officeId: 'review', memberId: 'm-review', trendById: '', status: 'doing', spec: 'A4 داخلي', demo: true },
    { id: 't7', title: 'غلاف كراسة تلوين، نسخة الواحة', officeId: 'books', memberId: 'm-books', trendById: 'm-trends', status: 'done', spec: 'A4', demo: true },
    { id: 't8', title: 'اعتماد عرض سعر لمدرسة النور', officeId: 'manager', memberId: 'm-manager', trendById: '', status: 'inbox', spec: 'عرض سعر', demo: true },
    { id: 't9', title: 'خطة الأسبوع الجاي لكل مكتب', officeId: 'deputy', memberId: 'm-deputy', trendById: '', status: 'doing', spec: 'خطة', demo: true },
    { id: 't10', title: 'فين ننشر كشاكيل ذاكرة الأرض عشان تبيع', officeId: 'channels', memberId: 'm-channels', trendById: 'm-trends', status: 'doing', spec: 'قنوات', demo: true },
    { id: 't11', title: 'داخلية ورقية لمنظّم أثر، ٢٤ صفحة A4', officeId: 'kdp', memberId: 'm-kdpint', trendById: 'm-trends', status: 'inbox', spec: 'A4 ٨.٢٧×١١.٦٩', demo: true, blocked: true, blockedWhy: 'أمازون مابتنشرش كتب ورقية بالعربي، فإما كيندل إي بوك أو طبعة محلية' },
    { id: 't12', title: 'غلاف كامل لمنظّم أثر على مقاس الـ٢٤ صفحة', officeId: 'kdp', memberId: 'm-kdpcover', trendById: '', status: 'inbox', spec: 'غلاف كامل', demo: true },
    { id: 't13', title: 'صفحة البيع على أمازون: العنوان والوصف والكلمات المفتاحية', officeId: 'kdp', memberId: 'm-kdp', trendById: 'm-trends', status: 'review', spec: 'صفحة البيع', demo: true },
    { id: 't14', title: 'فتح حساب التحويل بالجنيه على أمازون KDP', officeId: 'kdp', memberId: 'm-kdp', trendById: '', status: 'inbox', spec: 'حساب بنكي', demo: true },
];

const SEED_LEADS: Lead[] = [
    { id: 'l1', who: 'مدرسة النور الخاصة · أ. سامية', need: 'كشاكيل 30 طالب وستيكرز أسماء للفصول', source: 'جروب مدرسين على فيسبوك', officeId: 'books', stage: 'found', lastContact: 'النهاردة', nextAction: 'أبعت عرض سعر بالكمية والمقاس', phone: '', demo: true },
    { id: 'l2', who: 'أ. محمود · مدرس عربي', need: 'مذكرة عربي 20 صفحة بملف جاهز للطبع', source: 'تعليق على بوست أثر', officeId: 'digital', stage: 'quoted', lastContact: 'أمس', nextAction: 'أتابع بكرة لو مردّش', phone: '', demo: true },
    { id: 'l3', who: 'مكتبة الأمل', need: 'أغلفة كشاكيل بهوية المكتبة', source: 'جروب مكتبات وقرطاسية', officeId: 'books', stage: 'won', lastContact: 'الأسبوع اللي فات', nextAction: 'أسلّم الملف وأسألها عن رأيها', phone: '', demo: true },
    { id: 'l4', who: 'وليد · طالب', need: 'تنسيق وإخراج بحث تخرج 40 صفحة', source: 'تويتر', officeId: 'digital', stage: 'found', lastContact: 'امبارح', nextAction: 'أبعت السعر وأوضح إن الشغل تنسيق بس', phone: '', demo: true },
];

const SEED_PRODUCTS: Product[] = [
    {
        id: 'big-trucks-and-diggers', officeId: 'kdp', title: 'Big Trucks & Diggers', sub: 'أول كراسة تلوين · ٢-٤ سنين', demo: false,
        specs: ['٦٢ صفحة مطبوعة', '٣٠ رسمة تلوين', '٨.٥ × ١١ بوصة'],
    },
];

function seed(): Data {
    return {
        v: 5,
        offices: OFFICES.map((o) => ({ ...o })),
        members: SEED_MEMBERS.map((m) => ({ ...m })),
        tasks: SEED_TASKS.map((t) => ({ ...t })),
        handoffs: [{ id: 'h1', task: 'غلاف كشكول 40 ورقة بهوية مستقلة', from: 'مكتب الكشاكيل والتلوين', at: 'النهاردة' }],
        leads: SEED_LEADS.map((l) => ({ ...l })),
        products: SEED_PRODUCTS.map((p) => ({ ...p })),
    };
}

function hydrate(d: Data): Data {
    let next = d;
    if (!Array.isArray(next.leads)) next = { ...next, leads: SEED_LEADS.map((l) => ({ ...l })) };
    else next = { ...next, leads: next.leads.map((l) => ({ phone: '', ...l })) };
    // Products come from the build (public/products/<id>/), not from what the browser saved, so a
    // returning visitor sees the book that is actually shipped and no leftover demo product.
    next = { ...next, products: SEED_PRODUCTS.map((p) => ({ ...p })) };
    if (!next.offices.some((o) => o.id === 'kdp')) {
        const office = OFFICES.find((o) => o.id === 'kdp') as Office;
        const crew = SEED_MEMBERS.filter((m) => m.officeId === 'kdp');
        const work = SEED_TASKS.filter((t) => t.officeId === 'kdp');
        next = {
            ...next,
            offices: [...next.offices, { ...office }],
            members: [...next.members, ...crew.map((m) => ({ ...m }))],
            tasks: [...next.tasks, ...work.map((t) => ({ ...t }))],
        };
    }
    const kdpSrc = OFFICES.find((o) => o.id === 'kdp') as Office;
    if (kdpSrc) {
        next = {
            ...next,
            offices: next.offices.map((o) => (o.id === 'kdp' && !o.criteria
                ? { ...o, desc: kdpSrc.desc, duties: [...kdpSrc.duties], criteria: [...(kdpSrc.criteria || [])] }
                : o)),
            tasks: next.tasks.map((t) => {
                const src = SEED_TASKS.find((x) => x.id === t.id);
                return src && src.blocked && !t.blocked ? { ...t, status: src.status, blocked: true, blockedWhy: src.blockedWhy } : t;
            }),
        };
    }
    if (!next.offices.some((o) => o.id === 'cs')) {
        const office = OFFICES.find((o) => o.id === 'cs') as Office;
        const crew = SEED_MEMBERS.filter((m) => m.officeId === 'cs');
        next = { ...next, offices: [...next.offices, { ...office }], members: [...next.members, ...crew.map((m) => ({ ...m }))] };
    }
    return next;
}

const STAGES: { value: Stage; label: string; next: Stage | null; nextLabel: string }[] = [
    { value: 'found', label: 'اتلقت', next: 'quoted', nextLabel: 'بعتّ عرض السعر' },
    { value: 'quoted', label: 'اتعرض سعر', next: 'won', nextLabel: 'كسبناه' },
    { value: 'won', label: 'كسبنا', next: null, nextLabel: '' },
];
const stageMeta = (s: Stage) => STAGES.find((x) => x.value === s) ?? STAGES[0];

const PITCH: Record<string, string> = {
    social: 'إحنا بنعمل بوستات وريلز بمقاسات السوشيال جاهزة للنشر',
    digital: 'إحنا بنعمل ملفات وقوالب جاهزة للتسليم أو للطبع',
    books: 'إحنا بنعمل كشاكيل وكراسات تلوين من الغلاف لحد ملف المطبعة',
    stickers: 'إحنا بنعمل ستيكرز للمنتجات وأسماء الفصول',
    manager: 'إحنا بنمشي الطلب من أوله لآخره ونسلّمه جاهز',
    deputy: 'إحنا بنمشي الطلب ونتابعه لحد التسليم',
    kdp: 'إحنا بنجهّز نسخة ورقية تتباع على أمازون وتوصّل لحد باب البيت',
};

function draftFor(lead: Lead, data: Data) {
    const parts = lead.who.split('·').map((x) => x.trim()).filter(Boolean);
    const who = parts.find((x) => /^(أ\.|م\.|د\.|أستاذ|مهندس|دكتورة)/.test(x)) || parts[0];
    const need = lead.need.trim().replace(/\.$/, '');
    const pitch = PITCH[lead.officeId] || 'إحنا بنعمل دا ونسلّمه جاهز';
    return [
        `أهلاً ${who}، أنا أثر، تصميم وهوية بصرية.`,
        `شفت إنك بتدوّر على ${need}.`,
        `${pitch}. لو تحب أبعتلك عيّنة وسعر، ابعتلي الكمية والمقاس وأنا أجهّزهالك.`,
    ].join('\n');
}

function waLink(phone: string, text: string) {
    const digits = (phone || '').replace(/[^0-9]/g, '').replace(/^0+/, '');
    const number = digits ? (digits.startsWith('20') ? digits : `20${digits}`) : '';
    return `https://wa.me/${number}?text=${encodeURIComponent(text)}`;
}

const newId = (prefix: string) => `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

// Links into the app: #office/<desk> opens a desk, #office/<desk>/product/<id> opens a product.
// They are written when a product opens or closes, so a book can be sent as a link.
function readHash() {
    const raw = (typeof window === 'undefined' ? '' : window.location.hash).replace(/^#\/?/, '');
    const parts = raw.split('/').filter(Boolean);
    if (parts[0] !== 'office') return { office: '', product: '' };
    return { office: parts[1] || '', product: parts[2] === 'product' ? parts[3] || '' : '' };
}
function writeHash(value: string) {
    try { window.history.replaceState(null, '', value); } catch {}
}

// ---------- work orders ----------
// A batch file from أثر becomes real tasks. Nothing here claims progress: a row only carries the
// status the file reports, and a row the user has moved on the board is never overwritten.
type ImportPlan = {
    ok: boolean;
    error?: string;
    batch: string;
    adds: Task[];
    updates: Task[];
    same: Task[];
    keeps: Task[];
    stale: Task[];
    dropped: number;
    rejected: { id: string; why: string }[];
    notes: string[];
    byOffice: Record<string, number>;
    byStatus: Record<string, number>;
};

const emptyPlan = (error: string): ImportPlan => ({ ok: false, error, batch: '', adds: [], updates: [], same: [], keeps: [], stale: [], dropped: 0, rejected: [], notes: [], byOffice: {}, byStatus: {} });

// Two rows carry the same order only when every field the file owns matches. The user's own edits are
// not part of that comparison, so an untouched row re-imported unchanged is a no-op, not an overwrite.
function sameTask(a: Task, b: Task) {
    return a.title === b.title && a.officeId === b.officeId && a.memberId === b.memberId
        && a.status === b.status && a.spec === b.spec && a.priority === b.priority
        && a.output === b.output && !!a.blocked === !!b.blocked
        && (a.blockedWhy || '') === (b.blockedWhy || '') && (a.batch || '') === (b.batch || '');
}
const orderIdOf = (taskId: string) => taskId.replace(/^wo:/, '');

function planImport(store: Data, raw: string): ImportPlan {
    let payload: any;
    try { payload = JSON.parse(raw); } catch { return emptyPlan('الملف مش JSON سليم. لو النص مقطوع جرّب تفتح الملف تاني.'); }
    const list = Array.isArray(payload) ? payload : payload && Array.isArray(payload.orders) ? payload.orders : null;
    if (!list) return emptyPlan('الملف مفيهوش قايمة أوامر.');
    if (payload && payload.kind && payload.kind !== 'athr.work-orders') return emptyPlan('الملف مش ملف أوامر أثر.');
    const batch = String((payload && payload.batch) || '').trim() || `wo-import-${new Date().toISOString().slice(0, 10)}`;
    const rejected: { id: string; why: string }[] = [];
    const notes: string[] = [];
    const byOffice: Record<string, number> = {};
    const byStatus: Record<string, number> = {};
    const seen = new Set<string>();
    const incoming: Task[] = [];
    let ownerless = 0;
    list.forEach((o: any, i: number) => {
        const orderId = String((o && o.id) || '').trim();
        const title = String((o && o.title) || '').trim();
        const officeId = String((o && o.officeId) || '').trim();
        if (!orderId) { rejected.push({ id: `#${i + 1}`, why: 'من غير رقم' }); return; }
        if (seen.has(orderId)) { rejected.push({ id: orderId, why: 'مكرر في نفس الملف' }); return; }
        if (!title) { rejected.push({ id: orderId, why: 'من غير عنوان' }); return; }
        const office = store.offices.find((x) => x.id === officeId);
        if (!office) { rejected.push({ id: orderId, why: `مكتب مش موجود (${officeId || 'فاضي'})` }); return; }
        const wanted = String((o && o.status) || 'planned').trim();
        const status = STATUS_ALIAS[wanted.toLowerCase()] || STATUS_ALIAS[wanted];
        if (!status) { rejected.push({ id: orderId, why: `حالة مش معروفة (${wanted})` }); return; }
        seen.add(orderId);
        const wantedMember = String((o && o.memberId) || '').trim();
        const member = store.members.find((m) => m.id === wantedMember && m.officeId === officeId);
        if (wantedMember && !member) ownerless += 1;
        const priority = Number(o && o.priority);
        incoming.push({
            id: `wo:${orderId}`,
            title,
            officeId,
            memberId: member ? member.id : office.ownerId,
            trendById: '',
            status,
            spec: String((o && o.spec) || '').trim(),
            demo: false,
            order: true,
            batch,
            priority: priority === 1 || priority === 3 ? priority : 2,
            output: String((o && o.output) || '').trim(),
            blocked: !!(o && o.blocked),
            blockedWhy: String((o && o.blockedWhy) || '').trim(),
        });
        byOffice[officeId] = (byOffice[officeId] || 0) + 1;
        byStatus[status] = (byStatus[status] || 0) + 1;
    });
    if (ownerless > 0) notes.push(`${ownerless} أمر صاحبه مش في المكتب، راح لصاحب المكتب`);

    const droppedIds = new Set(store.droppedOrders || []);
    const existing = store.tasks.filter((t) => t.order);
    const existingById = new Map(existing.map((t) => [t.id, t]));
    const adds: Task[] = [];
    const updates: Task[] = [];
    const same: Task[] = [];
    const keeps: Task[] = [];
    let dropped = 0;
    incoming.forEach((row) => {
        const found = existingById.get(row.id);
        if (droppedIds.has(orderIdOf(row.id)) && !found) { dropped += 1; return; }
        if (!found) { adds.push(row); return; }
        if (found.edited) { keeps.push(found); return; }
        if (sameTask(found, row)) { same.push(found); return; }
        updates.push(row);
    });
    const inFile = new Set(incoming.map((r) => r.id));
    const stale = existing.filter((t) => t.batch === batch && !inFile.has(t.id));
    if (dropped > 0) notes.push(`${dropped} أمر كنت مسحته من المقر مش هيرجع`);
    return { ok: true, batch, adds, updates, same, keeps, stale, dropped, rejected, notes, byOffice, byStatus };
}

function applyImport(store: Data, plan: ImportPlan): Data {
    const byId = new Map(plan.updates.map((t) => [t.id, t]));
    return {
        ...store,
        tasks: [...store.tasks.map((t) => (byId.has(t.id) ? { ...(byId.get(t.id) as Task), edited: false } : t)), ...plan.adds],
    };
}

// A snapshot is taken before anything replaces data, so an import can always be undone.
const BACKUP_KEY = 'athr-office.backups.v1';
type Snapshot = { at: string; label: string; data: Data };

function readBackups(): Snapshot[] {
    try {
        const raw = window.localStorage.getItem(BACKUP_KEY);
        const list = raw ? JSON.parse(raw) : [];
        return Array.isArray(list) ? list.filter((s) => s && s.data) : [];
    } catch { return []; }
}

function pushBackup(label: string, data: Data) {
    try {
        const list = readBackups();
        list.unshift({ at: new Date().toISOString(), label, data });
        window.localStorage.setItem(BACKUP_KEY, JSON.stringify(list.slice(0, 3)));
    } catch {}
}

function popBackup(): Snapshot | null {
    try {
        const list = readBackups();
        const first = list.shift() || null;
        window.localStorage.setItem(BACKUP_KEY, JSON.stringify(list));
        return first;
    } catch { return null; }
}

function whenLabel(iso: string) {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${pad(d.getDate())}/${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// Saves to this browser's own storage, and falls back to memory when the page is not allowed to save.
function useSaved<T>(key: string, initial: T): [T, (value: T | ((prev: T) => T)) => void, { ready: boolean; message: string }] {
    const [ready] = useState(() => {
        try {
            const probe = `${key}.probe`;
            window.localStorage.setItem(probe, '1');
            window.localStorage.removeItem(probe);
            return true;
        } catch {
            return false;
        }
    });
    const [state, setState] = useState<T>(() => {
        if (!ready) return initial;
        try {
            const raw = window.localStorage.getItem(key);
            if (raw) return JSON.parse(raw) as T;
        } catch {}
        return initial;
    });
    const set = (value: T | ((prev: T) => T)) => setState((prev) => {
        const next = typeof value === 'function' ? (value as (prev: T) => T)(prev) : value;
        try { window.localStorage.setItem(key, JSON.stringify(next)); } catch {}
        return next;
    });
    return [state, set, {
        ready,
        message: ready
            ? 'البيانات محفوظة على الجهاز دا وهتفضل زي ما هي بعد ما تقفل الصفحة وتفتحها تاني.'
            : 'المتصفح مش سامح بالحفظ في الصفحة دي، فالتعديلات بتعيش طول ما الصفحة مفتوحة بس.',
    }];
}
const asText = (v: any) => (typeof v === 'string' ? v : v && v.target ? String(v.target.value ?? '') : '');

function Avatar({ color, variant }: { color: string; variant: number }) {
    const skin = ['#E8C9A6', '#D9AE86', '#C08A5E', '#F0D8BE'][variant % 4];
    const hair = ['#2B2320', '#4A3728', '#1F1B19', '#5A4632'][(variant + 1) % 4];
    return (
        <svg viewBox="0 0 48 48" className="ao-avatar" aria-hidden="true" focusable="false">
            <circle cx="24" cy="24" r="23" fill={color} opacity="0.14" />
            <path d="M10 48c0-8.6 6.3-13 14-13s14 4.4 14 13z" fill={color} />
            <circle cx="24" cy="20" r="8.6" fill={skin} />
            <path d="M15.2 19.4c0-6 3.6-9.4 8.8-9.4s8.8 3.4 8.8 9.4c-1.6-2.6-4.4-3.9-8.8-3.9s-7.2 1.3-8.8 3.9z" fill={hair} />
        </svg>
    );
}


function Composer({ data, officeId, onAdd }: { data: Data; officeId: string; onAdd: (title: string) => void }) {
    const [text, setText] = useState('');
    const office = data.offices.find((o) => o.id === officeId);
    const owner = data.members.find((m) => m.id === (office ? office.ownerId : ''));
    const chips = ['بوست إنستجرام لمنتج جديد', 'غلاف كشكول 60 ورقة', 'عرض سعر لمدرسة', 'ريل 30 ثانية'];
    const send = () => {
        const t = text.trim();
        if (!t) return;
        onAdd(t);
        setText('');
    };
    return (
        <div className="ao-compose">
            <div className="ao-compose__head">
                <p className="ao-compose__title">اكتب المهمة</p>
                <span className="ao-compose__to">{office ? `${office.name.replace('مكتب ', '')} · ${owner ? owner.name : 'من غير صاحب'}` : 'اختار مكتب'}</span>
            </div>
            <textarea
                className="ao-compose__box"
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="اكتب المهمة هنا…"
                aria-label="اكتب المهمة"
            />
            <div className="ao-chips">
                {chips.map((c) => <button key={c} type="button" className="ao-chip" onClick={() => setText(c)}>{c}</button>)}
            </div>
            <button type="button" className="ao-compose__go" disabled={!text.trim()} onClick={send}>ابعت للمكتب</button>
        </div>
    );
}

function RoomStrip({ data, selected, onSelect }: { data: Data; selected: string; onSelect: (id: string) => void }) {
    return (
        <div className="ao-rooms" role="list">
            {data.offices.map((o) => {
                const owner = data.members.find((m) => m.id === o.ownerId);
                const open = data.tasks.filter((t) => t.officeId === o.id && t.status !== 'done').length;
                const leads = data.leads.filter((l) => l.stage !== 'won').length;
                const goods = data.products.filter((p) => p.officeId === o.id).length;
                return (
                    <button key={o.id} type="button" role="listitem" className={`ao-room${selected === o.id ? ' is-on' : ''}`} onClick={() => onSelect(o.id)}>
                        <span className="ao-room__top">
                            <i className="ao-room__dot" style={{ background: o.accent }} aria-hidden="true" />
                            <span className="ao-room__name">{o.name.replace('مكتب ', '')}</span>
                        </span>
                        <span className="ao-room__who">{owner ? owner.name : 'من غير صاحب'}</span>
                        <span className="ao-room__meta">{o.id === 'cs' ? `${leads} ليد` : `${open} مهمة`}{goods > 0 ? ` · ${goods} منتج` : ''}</span>
                    </button>
                );
            })}
        </div>
    );
}

function Scene({ data, selected, onSelect }: { data: Data; selected: string; onSelect: (id: string) => void }) {
    return (
        <div className="ao-stage">
            <div className="ao-stage__wall" aria-hidden="true" />
            <div className="ao-stage__floor" aria-hidden="true" />
            <span className="ao-stage__mark" aria-hidden="true">أثر</span>
            <span className="ao-stage__tag">مقر أثر · الدور الأول</span>
            {data.offices.map((o, i) => {
                const people = data.members.filter((m) => m.officeId === o.id);
                const owner = data.members.find((m) => m.id === o.ownerId);
                const open = data.tasks.filter((t) => t.officeId === o.id && t.status !== 'done').length;
                const openLeads = data.leads.filter((l) => l.stage !== 'won').length;
                const scale = 0.74 + (o.y / 100) * 0.5;
                return (
                    <button
                        key={o.id}
                        type="button"
                        className={`ao-desk${selected === o.id ? ' is-on' : ''}${o.kind === 'lead' ? ' ao-desk--lead' : ''}`}
                        style={{ left: `${o.x}%`, top: `${o.y}%`, ['--ao-scale' as any]: scale, ['--ao-accent' as any]: o.accent }}
                        onClick={() => onSelect(o.id)}
                        aria-pressed={selected === o.id}
                        aria-label={`${o.name}، صاحبها ${owner ? owner.name : 'غير معيّن'}، ${o.id === 'cs' ? `${openLeads} ليد مفتوح` : `${open} مهمة مفتوحة`}`}
                    >
                        <span className="ao-desk__shadow" aria-hidden="true" />
                        <span className="ao-desk__people">
                            {people.slice(0, 3).map((m, j) => <Avatar key={m.id} color={o.accent} variant={i + j} />)}
                            {people.length === 0 && <span className="ao-desk__vacant" aria-hidden="true">+</span>}
                        </span>
                        <span className="ao-desk__plate">
                            <span className="ao-desk__name">{o.name.replace('مكتب ', '')}</span>
                            <span className="ao-desk__meta">
                                {owner ? owner.name : 'من غير صاحب'}
                                {o.id === 'cs' ? (openLeads > 0 ? ` · ${openLeads} ليد` : '') : (open > 0 ? ` · ${open} مهمة` : '')}
                            </span>
                        </span>
                    </button>
                );
            })}
        </div>
    );
}

function taskSteps(task: Task, data: Data) {
    const office = data.offices.find((o) => o.id === task.officeId);
    const owner = data.members.find((m) => m.id === (office ? office.ownerId : ''));
    const trend = data.members.find((m) => m.id === task.trendById);
    const exec = data.members.find((m) => m.id === task.memberId);
    const reviewOffice = data.offices.find((o) => o.id === 'review');
    const reviewer = data.members.find((m) => m.id === (reviewOffice ? reviewOffice.ownerId : ''));
    const current = task.status === 'inbox' ? 1 : task.status === 'doing' ? 2 : task.status === 'review' ? 3 : 4;
    const at = (i: number) => (i < current ? 'is-done' : i === current ? 'is-now' : 'is-wait');
    return [
        { key: 'trend', label: 'ترند', name: trend ? trend.name : 'من غير ترند', cls: trend ? at(0) : 'is-wait' },
        { key: 'owner', label: 'استلم', name: owner ? owner.name : 'من غير صاحب', cls: at(1) },
        { key: 'exec', label: 'نفّذ', name: exec ? exec.name : 'غير معيّن', cls: at(2) },
        { key: 'review', label: 'راجع', name: reviewer ? reviewer.name : 'المراجعة', cls: at(3) },
    ];
}

function TaskPath({ task, data }: { task: Task; data: Data }) {
    const steps = taskSteps(task, data);
    return (
        <div className="ao-path" aria-label="مسار المهمة">
            {steps.map((step, i) => (
                <React.Fragment key={step.key}>
                    {i > 0 && <span className="ao-path__arrow" aria-hidden="true">←</span>}
                    <span className={`ao-step ${step.cls}`}>
                        <span className="ao-step__label">{step.label}</span>
                        <span className="ao-step__name">{step.name}</span>
                    </span>
                </React.Fragment>
            ))}
        </div>
    );
}

function StatusChip({ status }: { status: Status }) {
    return <span className={`ao-chip ao-chip--${status}`}>{statusMeta(status).label}</span>;
}

// Arabic reads right to left, so a plain "17×24" in a spec comes out as "24×17" on screen. Isolating the
// dimension keeps the two numbers in the order they were written.
const DIM = /(\d+(?:\.\d+)?\s*[×xX*]\s*\d+(?:\.\d+)?)/g;
function Num({ text }: { text: string }) {
    const parts = text.split(DIM);
    return <>{parts.map((part, i) => (i % 2 === 1 ? <span key={i} className="ao-num" dir="ltr">{part}</span> : part))}</>;
}

function TaskCard({ task, data, onMove, onRemove, showStatus }: { task: Task; data: Data; onMove: (id: string, s: Status) => void; onRemove: (id: string) => void; showStatus?: boolean }) {
    const [ask, setAsk] = useState(false);
    const office = data.offices.find((o) => o.id === task.officeId);
    const meta = statusMeta(task.status);
    return (
        <article className="ao-task">
            <div className="ao-task__top">
                <span className="ao-task__title">{task.title}</span>
                <span className="ao-task__tags">
                    {task.blocked && <span className="ao-block">موقوفة</span>}
                    {task.order && <span className="ao-order">أمر</span>}
                    {task.order && task.priority ? <span className={`ao-prio${task.priority === 1 ? ' ao-prio--1' : ''}`}>أولوية {task.priority}</span> : null}
                    {task.demo && <span className="ao-demo">تجريبي</span>}
                </span>
            </div>
            <div className="ao-task__meta">
                {showStatus && <StatusChip status={task.status} />}
                <span>{office ? office.name : 'مكتب محذوف'}</span>
                {task.spec ? <><span className="ao-dot" aria-hidden="true">·</span><span><Num text={task.spec} /></span></> : null}
            </div>
            {task.blocked && task.blockedWhy ? <p className="ao-block__why">موقوفة: {task.blockedWhy}</p> : null}
            {task.output ? <p className="ao-task__out">المطلوب: <Num text={task.output} /></p> : null}
            <TaskPath task={task} data={data} />
            <div className="ao-task__actions">
                {!task.blocked && meta.next && (
                    <FileButton variant="primary" compact onClick={() => onMove(task.id, meta.next as Status)}>{meta.nextLabel}</FileButton>
                )}
                {meta.back && (
                    <FileButton variant="ghost" compact onClick={() => onMove(task.id, meta.back as Status)}>{meta.backLabel}</FileButton>
                )}
                {ask
                    ? <FileButton variant="ghost" compact onClick={() => { onRemove(task.id); setAsk(false); }}>متأكد؟ امسح</FileButton>
                    : <FileButton variant="ghost" compact onClick={() => setAsk(true)}>امسح</FileButton>}
            </div>
        </article>
    );
}

function LeadPath({ lead }: { lead: Lead }) {
    const idx = STAGES.findIndex((x) => x.value === lead.stage);
    return (
        <div className="ao-lpath" aria-label="مسار الليد">
            {STAGES.map((x, i) => (
                <React.Fragment key={x.value}>
                    {i > 0 && <span className="ao-path__arrow" aria-hidden="true">←</span>}
                    <span className={`ao-lstep${i < idx || (i === idx && idx === STAGES.length - 1) ? ' is-done' : i === idx ? ' is-now' : ' is-wait'}`}>{x.label}</span>
                </React.Fragment>
            ))}
        </div>
    );
}

function LeadCard({ lead, data, onStage, onEdit, onRemove }: {
    lead: Lead;
    data: Data;
    onStage: (id: string, s: Stage) => void;
    onEdit: (id: string, patch: Partial<Lead>) => void;
    onRemove: (id: string) => void;
}) {
    const [edit, setEdit] = useState(false);
    const [ask, setAsk] = useState(false);
    const [draft, setDraft] = useState(() => draftFor(lead, data));
    const [showDraft, setShowDraft] = useState(false);
    const meta = stageMeta(lead.stage);
    const target = data.offices.find((o) => o.id === lead.officeId);
    const prev: Stage | null = lead.stage === 'quoted' ? 'found' : lead.stage === 'won' ? 'quoted' : null;
    return (
        <article className="ao-lead">
            <div className="ao-lead__top">
                <span className="ao-lead__name">{lead.who}</span>
                {lead.demo && <span className="ao-demo">تجريبي</span>}
            </div>
            <p className="ao-lead__need">{lead.need}</p>
            <LeadPath lead={lead} />
            <p className="ao-lead__meta">
                <span>جاي من: {lead.source}</span>
                <span className="ao-dot" aria-hidden="true">·</span>
                <span>رايح لمكتب: {target ? target.name.replace('مكتب ', '') : 'لسه مش محدد'}</span>
            </p>
            {edit ? (
                <div className="ao-lead__edit">
                    <TextField label="آخر تواصل" value={lead.lastContact} onChange={(v: any) => onEdit(lead.id, { lastContact: asText(v) })} />
                    <TextField label="الخطوة الجاية" value={lead.nextAction} onChange={(v: any) => onEdit(lead.id, { nextAction: asText(v) })} />
                    <TextField label="رقم الواتساب (اختياري)" value={lead.phone} onChange={(v: any) => onEdit(lead.id, { phone: asText(v) })} />
                    <FileButton variant="secondary" compact onClick={() => setEdit(false)}>خلصت</FileButton>
                </div>
            ) : (
                <dl className="ao-lead__facts">
                    <div><dt>آخر تواصل</dt><dd>{lead.lastContact || 'لسه'}</dd></div>
                    <div><dt>الخطوة الجاية</dt><dd>{lead.nextAction || 'لسه من غير خطوة'}</dd></div>
                </dl>
            )}
            <div className="ao-lead__wa">
                {showDraft ? (
                    <>
                        <label className="ao-lead__walabel" htmlFor={`wa-${lead.id}`}>رسالة واتساب جاهزة، عدّلها لو حبيت وبعتها بنفسك</label>
                        <textarea
                            id={`wa-${lead.id}`}
                            className="ao-lead__watext"
                            value={draft}
                            rows={7}
                            onChange={(e) => setDraft(e.target.value)}
                        />
                        <div className="ao-lead__waactions">
                            <a className="ao-wa" href={waLink(lead.phone, draft)} target="_blank" rel="noopener noreferrer">افتح واتساب</a>
                            <FileButton variant="ghost" compact onClick={() => setDraft(draftFor(lead, data))}>رجّع الصيغة</FileButton>
                            <FileButton variant="ghost" compact onClick={() => setShowDraft(false)}>اقفل</FileButton>
                        </div>
                        <p className="ao-lead__wanote">
                            {lead.phone ? 'هيفتح على رقم الليد.' : 'مفيش رقم مسجّل، فواتساب هيفتح تختار المحادثة. حط رقمه من «غيّر الخطوة».'}
                            {' '}مفيش أي رسالة بتتبعت لوحدها.
                        </p>
                    </>
                ) : (
                    <FileButton variant="secondary" compact onClick={() => setShowDraft(true)}>اكتب رسالة واتساب</FileButton>
                )}
            </div>
            <div className="ao-lead__actions">
                {meta.next && <FileButton variant="primary" compact onClick={() => onStage(lead.id, meta.next as Stage)}>{meta.nextLabel}</FileButton>}
                {prev && <FileButton variant="ghost" compact onClick={() => onStage(lead.id, prev)}>رجّع خطوة</FileButton>}
                {!edit && <FileButton variant="ghost" compact onClick={() => setEdit(true)}>غيّر الخطوة</FileButton>}
                {ask
                    ? <FileButton variant="ghost" compact onClick={() => { onRemove(lead.id); setAsk(false); }}>متأكد؟ امسح</FileButton>
                    : <FileButton variant="ghost" compact onClick={() => setAsk(true)}>امسح</FileButton>}
            </div>
        </article>
    );
}

function AddLead({ data, onAdd }: { data: Data; onAdd: (who: string, need: string, source: string, officeId: string, nextAction: string, phone: string) => void }) {
    const [open, setOpen] = useState(false);
    const [who, setWho] = useState('');
    const [need, setNeed] = useState('');
    const [source, setSource] = useState('');
    const [nextAction, setNextAction] = useState('');
    const [phone, setPhone] = useState('');
    const [officeId, setOfficeId] = useState(data.offices.some((o) => o.id === 'books') ? 'books' : data.offices[0].id);
    const [msg, setMsg] = useState('');
    if (!open) {
        return <div className="ao-addbar">
            <FileButton variant="primary" onClick={() => setOpen(true)}>سجّل ليد</FileButton>
            <span className="ao-muted">مين طلب إيه، جاي من فين، ومين هينفّذه.</span>
        </div>;
    }
    return (
        <div className="ao-form">
            <h4 className="ao-h4">ليد جديد</h4>
            <TextField label="مين (اسم أو جهة)" value={who} onChange={(v: any) => { setWho(asText(v)); setMsg(''); }} />
            <TextField label="عايز إيه" value={need} onChange={(v: any) => setNeed(asText(v))} />
            <TextField label="جاي من فين" value={source} onChange={(v: any) => setSource(asText(v))} />
            <ChoiceRow
                label="المكتب اللي هينفّذ"
                options={data.offices.filter((o) => o.id !== 'cs').map((o) => ({ value: o.id, label: o.name }))}
                value={officeId}
                onChange={(v: any) => setOfficeId(asText(v))}
            />
            <TextField label="الخطوة الجاية" value={nextAction} onChange={(v: any) => setNextAction(asText(v))} />
            <TextField label="رقم الواتساب (اختياري)" value={phone} onChange={(v: any) => setPhone(asText(v))} />
            <div className="ao-form__actions">
                <FileButton variant="primary" onClick={() => {
                    if (!who.trim()) { setMsg('اكتب مين طلب.'); return; }
                    onAdd(who.trim(), need.trim() || 'لسه مش موضح', source.trim() || 'مش معروف', officeId, nextAction.trim(), phone.trim());
                    setWho(''); setNeed(''); setSource(''); setNextAction(''); setPhone('');
                    setMsg('اتسجّل الليد في مرحلة اتلقت، ومكتوب له مسودة واتساب جاهزة فوق.');
                }}>سجّل الليد</FileButton>
                <FileButton variant="ghost" onClick={() => { setOpen(false); setMsg(''); }}>إلغاء</FileButton>
            </div>
            {msg && <p className="ao-note" role="status">{msg}</p>}
        </div>
    );
}

function Leads({ data, onAdd, onStage, onEdit, onRemove }: {
    data: Data;
    onAdd: (who: string, need: string, source: string, officeId: string, nextAction: string, phone: string) => void;
    onStage: (id: string, s: Stage) => void;
    onEdit: (id: string, patch: Partial<Lead>) => void;
    onRemove: (id: string) => void;
}) {
    const list = data.leads;
    const open = list.filter((l) => l.stage !== 'won').length;
    return (
        <div className="ao-stack">
            <h4 className="ao-h4">الليدز <span className="ao-count">{list.length}</span></h4>
            <p className="ao-muted">{open} ليد لسه مفتوح. كل ليد بيتحرك: اتلقت ← اتعرض سعر ← كسبنا.</p>
            {list.map((l) => <LeadCard key={l.id} lead={l} data={data} onStage={onStage} onEdit={onEdit} onRemove={onRemove} />)}
            {list.length === 0 && <p className="ao-muted">مفيش ليدز لسه. سجّل أول واحد من تحت.</p>}
            <AddLead data={data} onAdd={onAdd} />
        </div>
    );
}

function OfficePanel({ data, officeId, onMove, onRemove, leadHandlers }: {
    data: Data;
    officeId: string;
    onMove: (id: string, s: Status) => void;
    onRemove: (id: string) => void;
    leadHandlers: {
        onAdd: (who: string, need: string, source: string, officeId: string, nextAction: string, phone: string) => void;
        onStage: (id: string, s: Stage) => void;
        onEdit: (id: string, patch: Partial<Lead>) => void;
        onRemove: (id: string) => void;
    };
}) {
    const [who, setWho] = useState('all');
    const office = data.offices.find((o) => o.id === officeId);
    if (!office) return null;
    const people = data.members.filter((m) => m.officeId === office.id);
    const tasks = data.tasks.filter((t) => t.officeId === office.id && (who === 'all' || t.memberId === who));
    const log = data.handoffs.filter((h) => h.from === office.name).slice(0, 4);
    const incoming = data.leads.filter((l) => l.officeId === office.id && l.stage !== 'won');
    return (
        <div className="ao-panel">
            <div className="ao-panel__col">
            <div className="ao-panel__head">
                <span className="ao-panel__dot" style={{ background: office.accent }} aria-hidden="true" />
                <div>
                    <h3 className="ao-panel__title">{office.name}</h3>
                    <p className="ao-panel__kind">
                        {(office.kind === 'lead' ? 'مكتب قيادة' : office.kind === 'hunt' ? 'مكتب بيدوّر على شغل' : 'مكتب تنفيذ')}
                        {' · صاحبه '}
                        {((data.members.find((m) => m.id === office.ownerId) || {}).name) || 'غير معيّن'}
                    </p>
                </div>
            </div>
            <Products data={data} officeId={office.id} />
            <p className="ao-body">{office.desc}</p>
            <h4 className="ao-h4">بيعمل إيه</h4>
            <ul className="ao-list">{office.duties.map((d) => <li key={d}>{d}</li>)}</ul>
            {office.criteria && office.criteria.length > 0 && (
                <>
                    <h4 className="ao-h4">معايير المراجعة</h4>
                    <ul className="ao-list">{office.criteria.map((d) => <li key={d}>{d}</li>)}</ul>
                </>
            )}
            <h4 className="ao-h4">الفريق <span className="ao-count">{people.length}</span></h4>
            <div className="ao-crew">
                {who !== 'all' && (
                    <button type="button" className="ao-crew__row ao-crew__row--back" onClick={() => setWho('all')}>
                        <span className="ao-crew__head"><span className="ao-crew__name">رجّع لكل الفريق</span></span>
                        <span className="ao-crew__duty">دلوقتي بتشوف مهام {((people.find((m) => m.id === who) || {}).name) || 'حد'} بس</span>
                    </button>
                )}
                {people.map((m) => (
                    <button key={m.id} type="button" className={`ao-crew__row${who === m.id ? ' is-on' : ''}`} onClick={() => setWho(who === m.id ? 'all' : m.id)}>
                        <span className="ao-crew__head">
                            <span className="ao-crew__name">{m.name}</span>
                            <span className="ao-crew__title">{m.title}</span>
                            {m.demo && <span className="ao-demo">افتراضي</span>}
                        </span>
                        <span className="ao-crew__duty">{m.duty || 'من غير مسؤوليات محددة'}</span>
                    </button>
                ))}
                {people.length === 0 && <span className="ao-muted">مفيش حد في المكتب دا لسه. ضيف من تبويب الفريق.</span>}
            </div>
            </div>
            <div className="ao-panel__col">
            {office.id === 'cs' && <Leads data={data} {...leadHandlers} />}
            {office.id !== 'cs' && incoming.length > 0 && (
                <>
                    <h4 className="ao-h4">طلبات جاية من خدمة العملاء <span className="ao-count">{incoming.length}</span></h4>
                    <ul className="ao-incoming">
                        {incoming.map((l) => (
                            <li key={l.id}>
                                <span className="ao-incoming__name">{l.who}</span>
                                <span className="ao-incoming__need">{l.need}</span>
                                <span className="ao-lstep is-now">{stageMeta(l.stage).label}</span>
                            </li>
                        ))}
                    </ul>
                </>
            )}
            <h4 className="ao-h4">المهام {tasks.length > 0 && <span className="ao-count">{tasks.length}</span>}</h4>
            <div className="ao-stack">
                {tasks.map((t) => <TaskCard key={t.id} task={t} data={data} onMove={onMove} onRemove={onRemove} showStatus />)}
                {tasks.length === 0 && <p className="ao-muted">مفيش مهام هنا. أضف مهمة من اللوحة.</p>}
            </div>
            {log.length > 0 && (
                <>
                    <h4 className="ao-h4">سجل التسليم</h4>
                    <ul className="ao-log">
                        {log.map((h) => <li key={h.id}><span>{h.task}</span><span className="ao-log__at">راح لمكتب المراجعة · {h.at}</span></li>)}
                    </ul>
                </>
            )}
            </div>
        </div>
    );
}

function productShots(product: Product) {
    const files = PRODUCT_FILES[product.id];
    if (!files) return [];
    return [{ src: files.cover, label: 'الغلاف' }].concat(files.pages.map((src, i) => ({ src, label: `صفحة ${i + 1} من ${files.pages.length}` })));
}

function ProductViewer({ product, onClose }: { product: Product; onClose: () => void }) {
    const shots = useMemo(() => productShots(product), [product.id]);
    const [at, setAt] = useState(0);
    const stripRef = useRef<HTMLDivElement | null>(null);
    const touch = useRef<{ x: number; y: number } | null>(null);
    const total = shots.length;
    const go = (n: number) => setAt(Math.max(0, Math.min(total - 1, n)));

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onClose();
            if (e.key === 'ArrowLeft') setAt((v) => Math.min(total - 1, v + 1));
            if (e.key === 'ArrowRight') setAt((v) => Math.max(0, v - 1));
        };
        window.addEventListener('keydown', onKey);
        const before = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = before; };
    }, [total, onClose]);

    useEffect(() => {
        const strip = stripRef.current;
        const on = strip ? strip.querySelector('.is-on') : null;
        if (on && on.scrollIntoView) on.scrollIntoView({ block: 'nearest', inline: 'center' });
    }, [at]);

    useEffect(() => {
        // Pull the next and previous page while the current one is on screen, so a flip lands instantly.
        [shots[at + 1], shots[at - 1]].forEach((s) => {
            if (!s) return;
            const preload = new Image();
            preload.src = s.src;
        });
    }, [at, shots]);

    if (total === 0) return null;
    const shot = shots[at];
    const viewer = (
        <div className="ao-viewer" role="dialog" aria-modal="true" aria-label={`${product.title}، ${shot.label}`}>
            <div className="ao-viewer__bar">
                <div className="ao-viewer__titles">
                    <b>{product.title}{product.demo && <span className="ao-demo">تجريبي</span>}</b>
                    <span>{product.sub}</span>
                </div>
                <span className="ao-viewer__count">{shot.label}</span>
                <button type="button" className="ao-viewer__close" onClick={onClose} aria-label="اقفل">✕</button>
            </div>
            <div
                className="ao-viewer__stage"
                onTouchStart={(e) => { const t = e.touches[0]; touch.current = { x: t.clientX, y: t.clientY }; }}
                onTouchEnd={(e) => {
                    const start = touch.current;
                    if (!start) return;
                    const t = e.changedTouches[0];
                    const dx = t.clientX - start.x;
                    const dy = t.clientY - start.y;
                    touch.current = null;
                    if (Math.abs(dx) < 45 || Math.abs(dx) < Math.abs(dy)) return;
                    go(dx < 0 ? at + 1 : at - 1);
                }}
            >
                {at > 0 && <button type="button" className="ao-viewer__nav ao-viewer__nav--prev" onClick={() => go(at - 1)} aria-label="الصفحة اللي قبلها">›</button>}
                <img className="ao-viewer__page" src={shot.src} alt={`${product.title}، ${shot.label}`} decoding="async" />
                {at < total - 1 && <button type="button" className="ao-viewer__nav ao-viewer__nav--next" onClick={() => go(at + 1)} aria-label="الصفحة اللي بعدها">‹</button>}
            </div>
            <div className="ao-viewer__thumbs" ref={stripRef}>
                {shots.map((s, i) => (
                    <button key={s.src} type="button" className={`ao-viewer__thumb${i === at ? ' is-on' : ''}`} onClick={() => go(i)} aria-label={s.label} aria-pressed={i === at}>
                        <img src={s.src} alt="" loading="lazy" />
                        <span>{i === 0 ? 'غلاف' : i}</span>
                    </button>
                ))}
            </div>
            <p className="ao-viewer__note">
                {product.specs.join(' · ')}
                {product.demo ? ' · الصفحات دي نموذج مؤقت، وأول ما توصل الرسومات النهائية بتتبدل في مكانها.' : ''}
            </p>
        </div>
    );
    return createPortal(viewer, document.body);
}

function Products({ data, officeId }: { data: Data; officeId: string }) {
    const list = data.products.filter((p) => p.officeId === officeId);
    const [open, setOpen] = useState<Product | null>(() => {
        const wanted = readHash().product;
        return wanted ? list.find((p) => p.id === wanted) || null : null;
    });
    const show = (p: Product) => { setOpen(p); writeHash(`#office/${p.officeId}/product/${p.id}`); };
    const hide = () => { setOpen(null); writeHash(`#office/${officeId}`); };
    const ids = list.map((p) => p.id).join(',');
    useEffect(() => {
        // A book link pasted into an already-open app opens it too.
        const onHash = () => {
            const wanted = readHash().product;
            setOpen(wanted ? list.find((p) => p.id === wanted) || null : null);
        };
        window.addEventListener('hashchange', onHash);
        return () => window.removeEventListener('hashchange', onHash);
    }, [ids]);
    if (list.length === 0) return null;
    return (
        <>
            <h4 className="ao-h4">المنتجات اللي المكتب بيشتغل عليها <span className="ao-count">{list.length}</span></h4>
            <p className="ao-muted">دوس على المنتج تشوفه صفحة صفحة، وتقلّب بسحب الصفحة على الموبايل.</p>
            <div className="ao-products">
                {list.map((p) => {
                    const shots = productShots(p);
                    return (
                        <button key={p.id} type="button" className="ao-product" onClick={() => { if (shots.length) show(p); }} disabled={shots.length === 0}>
                            <span className="ao-product__cover">
                                {shots.length > 0
                                    ? <img src={shots[0].src} alt={`غلاف ${p.title}`} loading="lazy" />
                                    : <span className="ao-product__empty">مفيش صور</span>}
                                {shots.length > 0 && <span className="ao-product__pages">{Math.max(0, shots.length - 1)} صفحة</span>}
                            </span>
                            <span className="ao-product__name">{p.title}</span>
                            <span className="ao-product__sub">{p.sub}</span>
                            {p.demo && <span className="ao-demo">تجريبي</span>}
                        </button>
                    );
                })}
            </div>
            {open && <ProductViewer product={open} onClose={hide} />}
        </>
    );
}

function AddTask({ data, onAdd }: { data: Data; onAdd: (title: string, officeId: string, memberId: string, spec: string, trendById: string) => void }) {
    const [open, setOpen] = useState(false);
    const [title, setTitle] = useState('');
    const [spec, setSpec] = useState('');
    const [officeId, setOfficeId] = useState(data.offices[2] ? data.offices[2].id : data.offices[0].id);
    const [memberId, setMemberId] = useState('');
    const [trendById, setTrendById] = useState('');
    const trendPeople = data.members.filter((m) => m.officeId === 'trends');
    const people = data.members.filter((m) => m.officeId === officeId);
    const picked = people.some((m) => m.id === memberId) ? memberId : (people[0] ? people[0].id : '');
    const [msg, setMsg] = useState('');

    const submit = () => {
        const name = title.trim();
        if (!name) { setMsg('اكتب اسم المهمة الأول.'); return; }
        onAdd(name, officeId, picked, spec.trim(), trendById);
        setTitle('');
        setSpec('');
        setMsg('اتضافت المهمة في عمود وارد.');
    };

    if (!open) {
        return <div className="ao-addbar">
            <FileButton variant="primary" onClick={() => setOpen(true)}>أضف مهمة</FileButton>
            <span className="ao-muted">تضيفها على مكتب وتحدد مين هيعملها.</span>
        </div>;
    }
    return (
        <div className="ao-form">
            <h4 className="ao-h4">مهمة جديدة</h4>
            <TextField label="اسم المهمة" value={title} onChange={(v: any) => { setTitle(asText(v)); setMsg(''); }} />
            <ChoiceRow label="المكتب" options={data.offices.map((o) => ({ value: o.id, label: o.name }))} value={officeId} onChange={(v: any) => setOfficeId(asText(v))} />
            {people.length > 0
                ? <ChoiceRow label="مين هيعملها" options={people.map((m) => ({ value: m.id, label: m.name }))} value={picked} onChange={(v: any) => setMemberId(asText(v))} />
                : <p className="ao-muted">المكتب دا مفيش فيه حد. ضيف موظف من تبويب الفريق الأول.</p>}
            {trendPeople.length > 0 && (
                <ChoiceRow
                    label="الترند جاي من مين"
                    options={[{ value: '', label: 'من غير ترند' }].concat(trendPeople.map((m) => ({ value: m.id, label: m.name })))}
                    value={trendById}
                    onChange={(v: any) => setTrendById(asText(v))}
                />
            )}
            <TextField label="المقاس أو النوع (اختياري)" value={spec} onChange={(v: any) => setSpec(asText(v))} />
            <div className="ao-form__actions">
                <FileButton variant="primary" onClick={submit}>كلّف بالمهمة</FileButton>
                <FileButton variant="ghost" onClick={() => { setOpen(false); setMsg(''); }}>إلغاء</FileButton>
            </div>
            {msg && <p className="ao-note" role="status">{msg}</p>}
        </div>
    );
}

function Team({ data, onAdd, onEdit, onRemove }: { data: Data; onAdd: (n: string, t: string, d: string, o: string) => void; onEdit: (id: string, patch: Partial<Member>) => void; onRemove: (id: string) => void }) {
    const [name, setName] = useState('');
    const [title, setTitle] = useState('');
    const [duty, setDuty] = useState('');
    const [officeId, setOfficeId] = useState(data.offices[2] ? data.offices[2].id : data.offices[0].id);
    const [msg, setMsg] = useState('');
    const [editing, setEditing] = useState('');
    const [confirm, setConfirm] = useState('');

    const add = () => {
        if (!name.trim()) { setMsg('اكتب اسم الموظف.'); return; }
        onAdd(name.trim(), title.trim() || 'بدون مسمى', duty.trim(), officeId);
        setMsg(`اتضاف ${name.trim()} على ${(data.offices.find((o) => o.id === officeId) || data.offices[0]).name}.`);
        setName('');
        setTitle('');
        setDuty('');
    };

    return (
        <div className="ao-grid2">
            <div className="ao-stack">
                <h4 className="ao-h4">الفريق <span className="ao-count">{data.members.length}</span></h4>
                {data.members.map((m) => {
                    const office = data.offices.find((o) => o.id === m.officeId);
                    const open = data.tasks.filter((t) => t.memberId === m.id && t.status !== 'done').length;
                    if (editing === m.id) {
                        return <div key={m.id} className="ao-form ao-form--inline">
                            <TextField label="الاسم" value={m.name} onChange={(v: any) => onEdit(m.id, { name: asText(v) })} />
                            <TextField label="المسمى" value={m.title} onChange={(v: any) => onEdit(m.id, { title: asText(v) })} />
                            <TextField label="مسؤول عن إيه" value={m.duty} onChange={(v: any) => onEdit(m.id, { duty: asText(v) })} />
                            <ChoiceRow label="المكتب" options={data.offices.map((o) => ({ value: o.id, label: o.name }))} value={m.officeId} onChange={(v: any) => onEdit(m.id, { officeId: asText(v) })} />
                            <FileButton variant="secondary" compact onClick={() => setEditing('')}>خلصت التعديل</FileButton>
                        </div>;
                    }
                    return <div key={m.id} className="ao-row">
                        <div className="ao-row__main">
                            <span className="ao-row__name">{m.name} {m.demo && <span className="ao-demo">افتراضي</span>}</span>
                            <span className="ao-row__sub">{m.title} · {office ? office.name : 'من غير مكتب'} · {open} مهمة مفتوحة</span>
                            <span className="ao-row__duty">{m.duty || 'من غير مسؤوليات محددة'}</span>
                        </div>
                        <div className="ao-row__actions">
                            <FileButton variant="ghost" compact onClick={() => setEditing(m.id)}>تعديل</FileButton>
                            {confirm === m.id
                                ? <FileButton variant="ghost" compact onClick={() => { onRemove(m.id); setConfirm(''); }}>متأكد؟</FileButton>
                                : <FileButton variant="ghost" compact onClick={() => setConfirm(m.id)}>امسح</FileButton>}
                        </div>
                    </div>;
                })}
            </div>
            <div className="ao-form">
                <h4 className="ao-h4">موظف جديد</h4>
                <TextField label="الاسم" value={name} onChange={(v: any) => { setName(asText(v)); setMsg(''); }} />
                <TextField label="المسمى" value={title} onChange={(v: any) => setTitle(asText(v))} />
                <TextField label="مسؤول عن إيه" value={duty} onChange={(v: any) => setDuty(asText(v))} />
                <ChoiceRow label="المكتب" options={data.offices.map((o) => ({ value: o.id, label: o.name }))} value={officeId} onChange={(v: any) => setOfficeId(asText(v))} />
                <div className="ao-form__actions"><FileButton variant="primary" onClick={add}>ضيف للفريق</FileButton></div>
                {msg && <p className="ao-note" role="status">{msg}</p>}
            </div>
        </div>
    );
}

function Orders({ data, onImport, onRestore, onDropBatch }: {
    data: Data;
    onImport: (plan: ImportPlan) => void;
    onRestore: (snap: Snapshot) => void;
    onDropBatch: (batch: string) => void;
}) {
    const [plan, setPlan] = useState<ImportPlan | null>(null);
    const [source, setSource] = useState('');
    const [msg, setMsg] = useState('');
    const [paste, setPaste] = useState('');
    const [backups, setBackups] = useState<Snapshot[]>(() => readBackups());
    const [done, setDone] = useState('');
    const inputRef = useRef<HTMLInputElement>(null);

    const batches = useMemo(() => {
        const map = new Map<string, number>();
        data.tasks.filter((t) => t.order).forEach((t) => {
            const key = t.batch || 'بدون دفعة';
            map.set(key, (map.get(key) || 0) + 1);
        });
        return Array.from(map.entries());
    }, [data.tasks]);

    const ordersTotal = data.tasks.filter((t) => t.order).length;

    const readText = (text: string, name: string) => {
        setSource(name);
        setDone('');
        const next = planImport(data, text);
        setPlan(next);
        setMsg(next.ok ? '' : next.error || 'الملف مش مقروء.');
    };

    const pickFile = async (file: File | undefined | null) => {
        if (!file) return;
        setMsg('');
        try {
            const text = await file.text();
            readText(text, file.name || 'ملف');
        } catch {
            setMsg('مش عارف أقرا الملف دا. جرّب تفتحه وتلزق النص في الخانة اللي تحت.');
        }
    };

    const commit = () => {
        if (!plan || !plan.ok) return;
        onImport(plan);
        const added = plan.adds.length;
        const updated = plan.updates.length;
        const kept = plan.keeps.length;
        setDone(`اتضاف ${added} أمر${updated ? ` واتحدّث ${updated}` : ''}${kept ? `، و${kept} أمر سايبنه زي ما هو` : ''}.`);
        setPlan(null);
        setPaste('');
        setMsg('');
        setBackups(readBackups());
        if (inputRef.current) inputRef.current.value = '';
    };

    const restore = () => {
        const snap = popBackup();
        setBackups(readBackups());
        if (!snap) { setMsg('مفيش نسخة محفوظة ترجعلها.'); return; }
        onRestore(snap);
        setDone(`رجعت البيانات اللي كانت محفوظة قبل كدا (${whenLabel(snap.at)}).`);
        setPlan(null);
    };

    const preview = plan && plan.ok ? plan : null;
    const changes = preview ? preview.adds.length + preview.updates.length : 0;

    return (
        <div className="ao-form ao-orders">
            <h4 className="ao-h4">أوامر الشغل <span className="ao-count">{ordersTotal}</span></h4>
            <p className="ao-body">
                الأوامر اللي بتوصل من أثر بتتحول لمهام حقيقية على مكاتبها. الملف بتختاره من جهازك، ومفيش حاجة بتترفع على النت.
                الاستيراد بيحصل على الجهاز اللي قدامك بس، فلو نزّلت الملف على التليفون كمان، استورده من الإعدادات هناك مرة كمان.
            </p>
            <div className="ao-form__actions">
                <FileButton variant="secondary" onClick={() => inputRef.current && inputRef.current.click()}>اختار ملف الأوامر</FileButton>
                <input
                    ref={inputRef}
                    className="ao-file"
                    type="file"
                    accept=".json,.txt,application/json,text/plain"
                    onChange={(e) => pickFile(e.target.files && e.target.files[0])}
                />
            </div>
            <label className="ao-label" htmlFor="ao-paste">أو الصق نص الملف هنا</label>
            <textarea
                id="ao-paste"
                className="ao-textarea"
                rows={4}
                value={paste}
                placeholder='{"kind":"athr.work-orders","orders":[ ... ]}'
                onChange={(e) => setPaste(e.target.value)}
            />
            <div className="ao-form__actions">
                <FileButton variant="ghost" compact onClick={() => {
                    if (!paste.trim()) { setMsg('مفيش نص في الخانة.'); return; }
                    readText(paste, 'نص ملزوق');
                }}>اقرا النص</FileButton>
            </div>

            {msg && <p className="ao-note ao-note--bad" role="status">{msg}</p>}

            {preview && (
                <div className="ao-report">
                    <p className="ao-report__head">
                        الملف: <bdi className="ao-report__id">{source}</bdi>
                    </p>
                    <p className="ao-report__head">
                        الدفعة: <bdi className="ao-report__id">{preview.batch}</bdi> · {preview.adds.length + preview.updates.length + preview.same.length + preview.keeps.length} أمر مقبول
                    </p>
                    {preview.adds.length > 0 && (
                        <p className="ao-report__line">هيتضاف <b>{preview.adds.length}</b> أمر جديد.</p>
                    )}
                    {preview.updates.length > 0 && (
                        <p className="ao-report__line ao-report__line--warn">
                            هيتحدّث <b>{preview.updates.length}</b> أمر موجود بنفس الرقم، وبيانات الملف هتستبدل اللي في المقر.
                        </p>
                    )}
                    {preview.same.length > 0 && (
                        <p className="ao-report__line">
                            <b>{preview.same.length}</b> أمر زي ما هو في الملف، مفيش تغيير فيه.
                        </p>
                    )}
                    {preview.keeps.length > 0 && (
                        <p className="ao-report__line">
                            <b>{preview.keeps.length}</b> أمر انت حرّكته بنفسك هيفضل زي ما هو، والملف مش هيلمسه.
                        </p>
                    )}
                    {preview.stale.length > 0 && (
                        <p className="ao-report__line">
                            <b>{preview.stale.length}</b> أمر من نفس الدفعة مش موجود في الملف الجديد. هيفضل زي ما هو، ومش هيتمسح لوحده.
                        </p>
                    )}
                    {preview.rejected.length > 0 && (
                        <div className="ao-report__line ao-report__line--bad">
                            <p><b>{preview.rejected.length}</b> سطر اترفض:</p>
                            <ul className="ao-rejects">
                                {preview.rejected.slice(0, 12).map((r, i) => <li key={`${r.id}-${i}`}>{r.id}: {r.why}</li>)}
                            </ul>
                            {preview.rejected.length > 12 && <p className="ao-note">وفيه {preview.rejected.length - 12} كمان.</p>}
                        </div>
                    )}
                    {preview.notes.map((n, i) => <p key={`n${i}`} className="ao-report__line">{n}</p>)}
                    <div className="ao-report__split">
                        {data.offices.map((o) => {
                            const n = preview.byOffice[o.id] || 0;
                            if (!n) return null;
                            return <span key={o.id} className="ao-chip"><span className="ao-swatch" style={{ background: o.accent }} aria-hidden="true" />{o.name} · {n}</span>;
                        })}
                    </div>
                    <div className="ao-form__actions">
                        <FileButton variant="primary" onClick={commit} disabled={changes === 0}>
                            {changes === 0 ? 'مفيش جديد في الملف' : 'استورد الأوامر'}
                        </FileButton>
                        <FileButton variant="ghost" compact onClick={() => { setPlan(null); setMsg(''); }}>إلغاء</FileButton>
                    </div>
                    <p className="ao-note">قبل الاستيراد بتتحفظ نسخة من بياناتك، وتقدر ترجعها من تحت.</p>
                </div>
            )}

            {done && <p className="ao-note" role="status">{done}</p>}

            {backups.length > 0 && (
                <div className="ao-report">
                    <p className="ao-report__line">في نسخة محفوظة قبل آخر تعديل ({whenLabel(backups[0].at)}).</p>
                    <div className="ao-form__actions">
                        <FileButton variant="secondary" compact onClick={restore}>رجّع النسخة دي</FileButton>
                    </div>
                </div>
            )}

            {batches.length > 0 && (
                <div className="ao-batches">
                    {batches.map(([batch, n]) => (
                        <div key={batch} className="ao-batch">
                            <span className="ao-batch__name">{batch}</span>
                            <span className="ao-batch__n">{n} أمر</span>
                            <FileButton variant="ghost" compact onClick={() => {
                                onDropBatch(batch);
                                setDone(`اتمسحت دفعة «${batch}» (${n} أمر).`);
                                setBackups(readBackups());
                            }}>امسح الدفعة</FileButton>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}

function Settings({ data, onOffice, onAddOffice, onClearDemo, onReset, onImport, onRestore, onDropBatch }: {
    data: Data;
    onOffice: (id: string, patch: Partial<Office>) => void;
    onAddOffice: (name: string, desc: string) => void;
    onClearDemo: () => void;
    onReset: () => void;
    onImport: (plan: ImportPlan) => void;
    onRestore: (snap: Snapshot) => void;
    onDropBatch: (batch: string) => void;
}) {
    const [name, setName] = useState('');
    const [desc, setDesc] = useState('');
    const [msg, setMsg] = useState('');
    const [editing, setEditing] = useState('');
    const demoMembers = data.members.filter((m) => m.demo).length;
    const demoTasks = data.tasks.filter((t) => t.demo).length;
    const demoLeads = data.leads.filter((l) => l.demo).length;
    const demoProducts = data.products.filter((p) => p.demo).length;
    return (
        <div className="ao-grid2">
            <div className="ao-stack">
                <h4 className="ao-h4">المكاتب <span className="ao-count">{data.offices.length}</span></h4>
                {data.offices.map((o) => {
                    if (editing === o.id) {
                        return (
                            <div key={o.id} className="ao-form ao-form--inline">
                                <TextField label="اسم المكتب" value={o.name} onChange={(v: any) => onOffice(o.id, { name: asText(v) })} />
                                <TextField label="شغله" value={o.desc} onChange={(v: any) => onOffice(o.id, { desc: asText(v) })} />
                                <FileButton variant="secondary" compact onClick={() => setEditing('')}>خلصت التعديل</FileButton>
                            </div>
                        );
                    }
                    return (
                        <div key={o.id} className="ao-row">
                            <div className="ao-row__main">
                                <span className="ao-row__name">
                                    <span className="ao-swatch" style={{ background: o.accent }} aria-hidden="true" />
                                    {o.name}
                                </span>
                                <span className="ao-row__sub">{o.desc}</span>
                            </div>
                            <div className="ao-row__actions">
                                <FileButton variant="ghost" compact onClick={() => setEditing(o.id)}>تعديل</FileButton>
                            </div>
                        </div>
                    );
                })}
            </div>
            <div className="ao-stack">
                <div className="ao-form">
                    <h4 className="ao-h4">مكتب جديد</h4>
                    <TextField label="الاسم" value={name} onChange={(v: any) => { setName(asText(v)); setMsg(''); }} />
                    <TextField label="شغله في سطر" value={desc} onChange={(v: any) => setDesc(asText(v))} />
                    <div className="ao-form__actions">
                        <FileButton variant="primary" onClick={() => {
                            if (!name.trim()) { setMsg('اكتب اسم المكتب.'); return; }
                            onAddOffice(name.trim(), desc.trim() || 'مكتب جديد في المقر.');
                            setName(''); setDesc(''); setMsg('اتضاف المكتب في المشهد.');
                        }}>ضيف مكتب</FileButton>
                    </div>
                    {msg && <p className="ao-note" role="status">{msg}</p>}
                </div>
                <Orders data={data} onImport={onImport} onRestore={onRestore} onDropBatch={onDropBatch} />
                <div className="ao-form">
                    <h4 className="ao-h4">البيانات</h4>
                    <p className="ao-body">فيه {demoMembers} موظف افتراضي و{demoTasks} مهمة تجريبية و{demoLeads} ليد تجريبي و{demoProducts} منتج تجريبي، كلهم معلّمين. امسحهم عشان تبدأ بفريقك الحقيقي، أو رجّع كل حاجة زي الأول.</p>
                    <div className="ao-form__actions">
                        <FileButton variant="secondary" onClick={onClearDemo}>امسح الفريق الافتراضي والمهام والليدز التجريبية</FileButton>
                        <FileButton variant="ghost" onClick={onReset}>رجّع كل حاجة زي الأول</FileButton>
                    </div>
                </div>
            </div>
        </div>
    );
}

export function App() {
    const [data, setData, saved] = useSaved('athr-office.v2', seed());
    const [view, setView] = useState<'office' | 'board' | 'team' | 'settings'>('office');
    const [selected, setSelected] = useState(() => {
        const wanted = readHash().office;
        return wanted && OFFICES.some((o) => o.id === wanted) ? wanted : 'manager';
    });
    const [memberSel, setMemberSel] = useState('');

    const store: Data = hydrate(data && data.offices ? data : seed());

    // A desk link tapped while the app is already open should still take you to that desk.
    const officesRef = useRef<Office[]>([]);
    officesRef.current = store.offices;
    useEffect(() => {
        const onHash = () => {
            const wanted = readHash().office;
            if (!wanted || !officesRef.current.some((o) => o.id === wanted)) return;
            setSelected(wanted);
            setView('office');
        };
        window.addEventListener('hashchange', onHash);
        return () => window.removeEventListener('hashchange', onHash);
    }, []);

    const update = (fn: (d: Data) => Data) => setData((prev: Data) => fn(hydrate(prev && prev.offices ? prev : seed())));

    const moveTask = (id: string, status: Status) => update((d) => {
        const task = d.tasks.find((t) => t.id === id);
        const office = task ? d.offices.find((o) => o.id === task.officeId) : undefined;
        const handoffs = task && status === 'review'
            ? [{ id: newId('h'), task: task.title, from: office ? office.name : 'مكتب', at: 'النهاردة' }, ...d.handoffs].slice(0, 20)
            : d.handoffs;
        return { ...d, tasks: d.tasks.map((t) => (t.id === id ? { ...t, status, ...(t.order ? { edited: true } : {}) } : t)), handoffs };
    });

    const removeTask = (id: string) => update((d) => {
        const task = d.tasks.find((t) => t.id === id);
        const droppedOrders = task && task.order
            ? Array.from(new Set([...(d.droppedOrders || []), orderIdOf(task.id)]))
            : d.droppedOrders;
        return { ...d, tasks: d.tasks.filter((t) => t.id !== id), droppedOrders };
    });

    // Importing always keeps a way back: the current data is snapshotted before it is replaced.
    const runImport = (plan: ImportPlan) => {
        pushBackup(`قبل استيراد ${plan.batch}`, store);
        setData(applyImport(store, plan));
    };

    const restoreBackup = (snap: Snapshot) => setData(snap.data);

    const dropBatch = (batch: string) => update((d) => {
        const gone = d.tasks.filter((t) => t.order && t.batch === batch);
        return {
            ...d,
            tasks: d.tasks.filter((t) => !(t.order && t.batch === batch)),
            droppedOrders: Array.from(new Set([...(d.droppedOrders || []), ...gone.map((t) => orderIdOf(t.id))])),
        };
    });

    const addLead = (who: string, need: string, source: string, officeId: string, nextAction: string, phone: string) => update((d) => ({
        ...d,
        leads: [{ id: newId('l'), who, need, source, officeId, stage: 'found', lastContact: 'النهاردة', nextAction, phone, demo: false }, ...d.leads],
    }));

    const stageLead = (id: string, stage: Stage) => update((d) => ({
        ...d,
        leads: d.leads.map((l) => (l.id === id ? { ...l, stage, lastContact: 'النهاردة' } : l)),
    }));

    const editLead = (id: string, patch: Partial<Lead>) => update((d) => ({
        ...d,
        leads: d.leads.map((l) => (l.id === id ? { ...l, ...patch } : l)),
    }));

    const removeLead = (id: string) => update((d) => ({ ...d, leads: d.leads.filter((l) => l.id !== id) }));

    const addTask = (title: string, officeId: string, memberId: string, spec: string, trendById: string) => update((d) => ({
        ...d,
        tasks: [{ id: newId('t'), title, officeId, memberId, trendById, spec, status: 'inbox', demo: false }, ...d.tasks],
    }));

    const addMember = (name: string, title: string, duty: string, officeId: string) => update((d) => ({
        ...d,
        members: [...d.members, { id: newId('m'), name, title, duty: duty || 'لسه من غير مسؤوليات محددة', officeId, demo: false }],
    }));

    const editMember = (id: string, patch: Partial<Member>) => update((d) => ({
        ...d,
        members: d.members.map((m) => (m.id === id ? { ...m, ...patch, demo: false } : m)),
    }));

    const removeMember = (id: string) => update((d) => ({
        ...d,
        members: d.members.filter((m) => m.id !== id),
        tasks: d.tasks.map((t) => (t.memberId === id ? { ...t, memberId: '' } : t)),
    }));

    const editOffice = (id: string, patch: Partial<Office>) => update((d) => ({
        ...d,
        offices: d.offices.map((o) => (o.id === id ? { ...o, ...patch } : o)),
    }));

    const addOffice = (name: string, desc: string) => update((d) => {
        const n = d.offices.length - 8;
        return {
            ...d,
            offices: [...d.offices, {
                id: newId('o'), name, kind: 'work', ownerId: '', desc, duties: ['حدد شغل المكتب من الإعدادات'],
                accent: ['#8A6A8C', '#3F6B5A', '#B4562F', '#5C6B8A'][n % 4],
                x: 12 + (n % 4) * 20, y: 96, demo: false,
            }],
        };
    });

    const clearDemo = () => update((d) => ({
        ...d,
        members: d.members.filter((m) => !m.demo),
        tasks: d.tasks.filter((t) => !t.demo),
        leads: d.leads.filter((l) => !l.demo),
        products: d.products.filter((p) => !p.demo),
    }));

    const reset = () => setData(seed());

    const openCount = store.tasks.filter((t) => t.status !== 'done').length;
    const openLeads = store.leads.filter((l) => l.stage !== 'won').length;
    const fact = `${store.offices.length} مكاتب · ${store.members.length} في الفريق · ${openCount} مهمة مفتوحة · ${openLeads} ليد`;

    return (
        <FileCard lang="ar" dir="rtl">
            <Header
                title="مقر أثر الافتراضي"
                fact={fact}
                intro="دوس على أي شخص أو أي مكتب تشوف شغله."
            />
            <ChoiceRow
                label="الشاشة"
                options={[{ value: 'office', label: 'المكتب' }, { value: 'board', label: 'اللوحة' }, { value: 'team', label: 'الفريق' }, { value: 'settings', label: 'الإعدادات' }]}
                value={view}
                onChange={(v: any) => setView(asText(v) as any)}
            />

            {view === 'office' && (
                <div className="ao-main">
                    <Office3D
                        data={store as any}
                        selectedOffice={selected}
                        selectedMember={memberSel}
                        onSelectOffice={(id) => { setMemberSel(''); setSelected(id); }}
                        onSelectMember={(id) => setMemberSel(id)}
                        onMove={(id, status) => moveTask(id, status as Status)}
                    />
                    <Composer
                        data={store}
                        officeId={selected}
                        onAdd={(title) => {
                            const office = store.offices.find((o) => o.id === selected);
                            addTask(title, selected, office ? office.ownerId : '', '', '');
                        }}
                    />
                    <RoomStrip data={store} selected={selected} onSelect={(id) => { setMemberSel(''); setSelected(id); }} />
                    <OfficePanel
                        data={store}
                        officeId={selected}
                        onMove={moveTask}
                        onRemove={removeTask}
                        leadHandlers={{ onAdd: addLead, onStage: stageLead, onEdit: editLead, onRemove: removeLead }}
                    />
                </div>
            )}

            {view === 'board' && (
                <Group label="لوحة المهام" heading>
                    <div className="ao-board">
                        {STATUS.map((s) => {
                            const list = store.tasks.filter((t) => t.status === s.value);
                            return (
                                <section key={s.value} className="ao-col">
                                    <div className="ao-col__head">
                                        <span className={`ao-chip ao-chip--${s.value}`}>{s.label}</span>
                                        <span className="ao-count">{list.length}</span>
                                    </div>
                                    <p className="ao-col__hint">{s.hint}</p>
                                    <div className="ao-stack">
                                        {list.map((t) => <TaskCard key={t.id} task={t} data={store} onMove={moveTask} onRemove={removeTask} />)}
                                        {list.length === 0 && <p className="ao-muted">فاضي</p>}
                                    </div>
                                </section>
                            );
                        })}
                    </div>
                    <AddTask data={store} onAdd={addTask} />
                </Group>
            )}

            {view === 'team' && (
                <Group label="الفريق" heading>
                    <Callout title="فريق افتراضي" tone="note">
                        كل الناس اللي في المقر دلوقتي شخصيات افتراضية، عشان تشوف المقر شغال من غير ما تدخل فريقك. غيّر الاسم أو المسمى أو المسؤولية من تحت، أو امسحهم كلهم من الإعدادات وابدأ بفريقك الحقيقي.
                    </Callout>
                    <Team data={store} onAdd={addMember} onEdit={editMember} onRemove={removeMember} />
                </Group>
            )}

            {view === 'settings' && (
                <Group label="الإعدادات" heading>
                    <Settings data={store} onOffice={editOffice} onAddOffice={addOffice} onClearDemo={clearDemo} onReset={reset} onImport={runImport} onRestore={restoreBackup} onDropBatch={dropBatch} />
                </Group>
            )}

            <Caption>
                {saved.ready
                    ? 'البيانات محفوظة على الجهاز دا وهتفضل زي ما هي بعد ما تقفل الصفحة وتفتحها تاني.'
                    : 'الصفحة دي مش سامحة بالحفظ، فالتعديلات بتعيش طول ما الصفحة مفتوحة بس. الحفظ الدائم محتاج نسخة على استضافة عادية زي GitHub Pages.'}
            </Caption>
            <Closing>مفيش أي حاجة بتتبعت لبره الصفحة، ومفيش ربط بتقويم أو CRM في النسخة دي.</Closing>
        </FileCard>
    );
}
