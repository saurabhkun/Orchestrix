import { useCallback, useEffect, useState } from 'react';
import {
  Award,
  Camera,
  CheckCircle2,
  Flag,
  HelpCircle,
  MessageSquare,
  Plus,
  Shield,
  Star,
} from 'lucide-react';
import api from '../api/client';
import type {
  CustomerReviewItem,
  FaqItem,
  GalleryItem,
  SuccessStoryItem,
  SupportRequestItem,
} from '../api/types';
import { useApp } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { Badge } from '@/components/ui/8bit/badge';
import { Button } from '@/components/ui/8bit/button';
import { Card } from '@/components/ui/8bit/card';
import { Input, Textarea } from '@/components/ui/8bit/input';
import { Select } from '@/components/ui/8bit/select';
import { PageHeader } from '@/components/app/PageHeader';
import { EmptyState, ErrorState, LoadingState } from '@/components/app/StateNotice';
import { useToast } from '@/components/app/ToastContext';
import { APP_CONTAINER_CLASS } from '../data/landingContent';

type CommunityTab = 'gallery' | 'before_after' | 'reviews' | 'stories' | 'support' | 'moderation';

const ALLOWED_IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const MAX_UPLOAD_BYTES = 1_200_000;

function readFileAsSafeDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
      reject(new Error('Only PNG, JPEG, or WEBP images are allowed.'));
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      reject(new Error('Image must be smaller than 1.2 MB.'));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read selected file.'));
    reader.readAsDataURL(file);
  });
}

export default function Community() {
  const { user } = useAuth();
  const { events, activeEventId } = useApp();
  const { showToast } = useToast();

  const [activeTab, setActiveTab] = useState<CommunityTab>('gallery');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [searchTerm, setSearchTerm] = useState('');

  const [gallery, setGallery] = useState<GalleryItem[]>([]);
  const [reviews, setReviews] = useState<CustomerReviewItem[]>([]);
  const [stories, setStories] = useState<SuccessStoryItem[]>([]);
  const [supportList, setSupportList] = useState<SupportRequestItem[]>([]);
  const [faqs, setFaqs] = useState<FaqItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Gallery / Before-After form state
  const [galTitle, setGalTitle] = useState('');
  const [galType, setGalType] = useState('wedding');
  const [galStyle, setGalStyle] = useState('');
  const [galDesc, setGalDesc] = useState('');
  const [galImageUrl, setGalImageUrl] = useState('');
  const [galBeforeUrl, setGalBeforeUrl] = useState('');
  const [galAfterUrl, setGalAfterUrl] = useState('');
  const [galEventId, setGalEventId] = useState(activeEventId || '');
  const [submittingGal, setSubmittingGal] = useState(false);

  // Review / Testimonial form state
  const [revTarget, setRevTarget] = useState<'platform' | 'vendor'>('platform');
  const [revVendorName, setRevVendorName] = useState('');
  const [revEventId, setRevEventId] = useState(activeEventId || '');
  const [revRating, setRevRating] = useState('5');
  const [revTitle, setRevTitle] = useState('');
  const [revComment, setRevComment] = useState('');
  const [revIsTestimonial, setRevIsTestimonial] = useState(false);
  const [submittingRev, setSubmittingRev] = useState(false);

  // Success story form state
  const [storyTitle, setStoryTitle] = useState('');
  const [storyType, setStoryType] = useState('wedding');
  const [storyBudget, setStoryBudget] = useState('');
  const [storyServices, setStoryServices] = useState('');
  const [storyChallenges, setStoryChallenges] = useState('');
  const [storySolutions, setStorySolutions] = useState('');
  const [storyOutcome, setStoryOutcome] = useState('');
  const [submittingStory, setSubmittingStory] = useState(false);

  // Support / Complaint / Suggestion form
  const [supType, setSupType] = useState<'support' | 'complaint' | 'suggestion'>('support');
  const [supSubject, setSupSubject] = useState('');
  const [supDesc, setSupDesc] = useState('');
  const [submittingSup, setSubmittingSup] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [g, r, s, sup, f] = await Promise.all([
        api.listGallery({
          event_type: categoryFilter,
          q: searchTerm.trim() || undefined,
        }),
        api.listReviews(),
        api.listSuccessStories(categoryFilter),
        api.listSupportRequests(),
        api.listFaqs(),
      ]);
      setGallery(g);
      setReviews(r);
      setStories(s);
      setSupportList(sup);
      setFaqs(f);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load Customer Experience data.');
    } finally {
      setLoading(false);
    }
  }, [categoryFilter, searchTerm]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleUploadFile = async (
    file: File | undefined,
    setter: (val: string) => void
  ) => {
    if (!file) return;
    try {
      const url = await readFileAsSafeDataUrl(file);
      setter(url);
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Upload rejected.', 'error');
    }
  };

  const handleGallerySubmit = async (e: React.FormEvent, isBeforeAfter: boolean) => {
    e.preventDefault();
    if (submittingGal || !galTitle.trim() || !galDesc.trim()) return;
    setSubmittingGal(true);
    try {
      await api.createGalleryItem({
        event_id: galEventId || undefined,
        title: galTitle.trim(),
        event_type: galType,
        decor_style: galStyle.trim() || undefined,
        description: galDesc.trim(),
        image_url: isBeforeAfter ? undefined : galImageUrl.trim() || undefined,
        before_image_url: isBeforeAfter ? galBeforeUrl.trim() || undefined : undefined,
        after_image_url: isBeforeAfter ? galAfterUrl.trim() || undefined : undefined,
        is_before_after: isBeforeAfter,
      });
      setGalTitle('');
      setGalStyle('');
      setGalDesc('');
      setGalImageUrl('');
      setGalBeforeUrl('');
      setGalAfterUrl('');
      showToast('Showcase entry submitted.', 'success');
      await loadAll();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Could not submit gallery item.', 'error');
    } finally {
      setSubmittingGal(false);
    }
  };

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRev || !revTitle.trim() || !revComment.trim()) return;
    setSubmittingRev(true);
    try {
      await api.createReview({
        event_id: revEventId || undefined,
        target_type: revTarget,
        vendor_name: revTarget === 'vendor' ? revVendorName.trim() || undefined : undefined,
        rating: Number(revRating),
        title: revTitle.trim(),
        comment: revComment.trim(),
        is_testimonial: revIsTestimonial,
      });
      setRevTitle('');
      setRevComment('');
      setRevVendorName('');
      setRevIsTestimonial(false);
      showToast('Review published.', 'success');
      await loadAll();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Could not submit review.', 'error');
    } finally {
      setSubmittingRev(false);
    }
  };

  const handleReportReview = async (reviewId: string) => {
    try {
      await api.reportReview(reviewId, 'Reported by organizer for moderation review');
      showToast('Review flagged for moderation.', 'success');
      await loadAll();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Report failed.', 'error');
    }
  };

  const handleStorySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingStory || !storyTitle.trim() || !storyOutcome.trim()) return;
    setSubmittingStory(true);
    try {
      await api.createSuccessStory({
        title: storyTitle.trim(),
        event_type: storyType,
        budget_range: storyBudget.trim() || 'Not disclosed',
        services_used: storyServices.trim() || 'AI Planner',
        challenges: storyChallenges.trim() || 'Schedule & budget alignment',
        solutions: storySolutions.trim() || 'PlanForge + multi-agent optimization',
        outcome: storyOutcome.trim(),
      });
      setStoryTitle('');
      setStoryBudget('');
      setStoryServices('');
      setStoryChallenges('');
      setStorySolutions('');
      setStoryOutcome('');
      showToast('Success story submitted.', 'success');
      await loadAll();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Failed to submit story.', 'error');
    } finally {
      setSubmittingStory(false);
    }
  };

  const handleSupportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingSup || !supSubject.trim() || !supDesc.trim()) return;
    setSubmittingSup(true);
    try {
      await api.createSupportRequest({
        event_id: activeEventId || undefined,
        request_type: supType,
        subject: supSubject.trim(),
        description: supDesc.trim(),
      });
      setSupSubject('');
      setSupDesc('');
      showToast('Request submitted for tracking.', 'success');
      await loadAll();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Could not submit request.', 'error');
    } finally {
      setSubmittingSup(false);
    }
  };

  const regularGallery = gallery.filter((g) => !g.is_before_after);
  const beforeAfterGallery = gallery.filter((g) => g.is_before_after);

  return (
    <div className={`${APP_CONTAINER_CLASS} py-6 space-y-6`}>
      <PageHeader
        title="Showcase & Support"
        subtitle="Real event galleries, before-and-after transformations, verified customer reviews, success stories, and support tracking."
      />

      {/* Tabs */}
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Customer Experience sections">
        {(
          [
            { id: 'gallery', label: 'Event Gallery' },
            { id: 'before_after', label: 'Before & After' },
            { id: 'reviews', label: 'Testimonials & Reviews' },
            { id: 'stories', label: 'Success Stories' },
            { id: 'support', label: 'Feedback & Support' },
            ...(user?.is_admin ? [{ id: 'moderation' as CommunityTab, label: 'Moderation' }] : []),
          ] as { id: CommunityTab; label: string }[]
        ).map((tab) => (
          <Button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            variant={activeTab === tab.id ? 'default' : 'outline'}
            size="sm"
            onClick={() => setActiveTab(tab.id)}
          >
            {tab.label}
          </Button>
        ))}
      </div>

      {error && <ErrorState message={error} onRetry={loadAll} />}
      {loading && <LoadingState message="Loading showcase and feedback..." />}

      {/* Search & Category Filters for Gallery / Before-After / Stories */}
      {(activeTab === 'gallery' || activeTab === 'before_after' || activeTab === 'stories') && (
        <div className="flex flex-wrap items-center gap-3">
          <div className="w-48">
            <Select
              aria-label="Filter by event category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
            >
              <option value="all">All categories</option>
              <option value="wedding">Wedding</option>
              <option value="birthday">Birthday</option>
              <option value="corporate">Corporate</option>
              <option value="college_fest">College Event</option>
            </Select>
          </div>
          {activeTab !== 'stories' && (
            <div className="flex-1 min-w-[200px] max-w-sm relative">
              <Input
                aria-label="Search showcase"
                placeholder="Search title, decor style, description..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>
          )}
        </div>
      )}

      {/* TAB 1 & 2: EVENT GALLERY & BEFORE-AFTER */}
      {(activeTab === 'gallery' || activeTab === 'before_after') && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <Card className="lg:col-span-4 p-5 space-y-3">
            <div className="flex items-center gap-2 pb-2 border-b-2 border-[#1F1A17]">
              <Camera size={16} aria-hidden="true" />
              <h2 className="font-pixel text-[18px] font-bold text-[#1F1A17] leading-none">
                {activeTab === 'before_after' ? 'Submit Before & After' : 'Share Event Photo'}
              </h2>
            </div>

            <form
              onSubmit={(e) => handleGallerySubmit(e, activeTab === 'before_after')}
              className="space-y-3"
            >
              <Input
                aria-label="Showcase title"
                placeholder="e.g., Courtyard Floral Transformation"
                value={galTitle}
                onChange={(e) => setGalTitle(e.target.value)}
              />
              <div className="grid grid-cols-2 gap-2">
                <Select aria-label="Event category" value={galType} onChange={(e) => setGalType(e.target.value)}>
                  <option value="wedding">Wedding</option>
                  <option value="birthday">Birthday</option>
                  <option value="corporate">Corporate</option>
                  <option value="college_fest">College Event</option>
                </Select>
                <Input
                  aria-label="Decoration style"
                  placeholder="Decor style"
                  value={galStyle}
                  onChange={(e) => setGalStyle(e.target.value)}
                />
              </div>
              <Select aria-label="Link event" value={galEventId} onChange={(e) => setGalEventId(e.target.value)}>
                <option value="">Optional linked event</option>
                {events.map((ev) => (
                  <option key={ev.id} value={ev.id}>{ev.name}</option>
                ))}
              </Select>
              <Textarea
                aria-label="Description"
                rows={2}
                placeholder="Describe the venue, setup, or transformation..."
                value={galDesc}
                onChange={(e) => setGalDesc(e.target.value)}
              />

              {activeTab === 'gallery' ? (
                <div className="space-y-1.5">
                  <Input
                    aria-label="Photo HTTPS URL"
                    placeholder="https://... or upload image below"
                    value={galImageUrl.startsWith('data:') ? 'Image file attached' : galImageUrl}
                    onChange={(e) => setGalImageUrl(e.target.value)}
                  />
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => handleUploadFile(e.target.files?.[0], setGalImageUrl)}
                    className="text-xs font-retro-mono"
                  />
                </div>
              ) : (
                <div className="space-y-2 text-xs font-retro-mono">
                  <div>
                    <span className="block font-bold mb-1">Before photo (PNG/JPEG/WEBP)</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={(e) => handleUploadFile(e.target.files?.[0], setGalBeforeUrl)}
                    />
                  </div>
                  <div>
                    <span className="block font-bold mb-1">After photo (PNG/JPEG/WEBP)</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={(e) => handleUploadFile(e.target.files?.[0], setGalAfterUrl)}
                    />
                  </div>
                </div>
              )}

              <Button type="submit" disabled={submittingGal} className="w-full">
                <Plus size={14} aria-hidden="true" />
                {submittingGal ? 'Submitting...' : 'Submit for Showcase'}
              </Button>
            </form>
          </Card>

          <div className="lg:col-span-8">
            {(activeTab === 'gallery' ? regularGallery : beforeAfterGallery).length === 0 ? (
              <EmptyState
                title={
                  activeTab === 'before_after'
                    ? 'No before-and-after transformations yet'
                    : 'No real event photos shared yet'
                }
                description="Orchestrix never displays fake stock event photos. Submit your own real event showcase on the left."
              />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {(activeTab === 'gallery' ? regularGallery : beforeAfterGallery).map((item) => (
                  <Card key={item.id} className="p-4 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Badge variant="outline" font="mono">{item.event_type}</Badge>
                      <Badge variant={item.moderation_status === 'approved' ? 'success' : 'secondary'} font="mono">
                        {item.moderation_status}
                      </Badge>
                    </div>
                    <h3 className="font-pixel text-[18px] font-bold text-[#1F1A17]">{item.title}</h3>
                    {item.is_before_after ? (
                      <div className="grid grid-cols-2 gap-2">
                        {item.before_image_url && (
                          <div>
                            <span className="font-retro-mono text-[10px] uppercase block mb-1">Before</span>
                            <img src={item.before_image_url} alt={`${item.title} before`} className="w-full h-32 object-cover border-2 border-[#1F1A17]" />
                          </div>
                        )}
                        {item.after_image_url && (
                          <div>
                            <span className="font-retro-mono text-[10px] uppercase block mb-1">After</span>
                            <img src={item.after_image_url} alt={`${item.title} after`} className="w-full h-32 object-cover border-2 border-[#1F1A17]" />
                          </div>
                        )}
                      </div>
                    ) : (
                      item.image_url && (
                        <img src={item.image_url} alt={item.title} className="w-full h-44 object-cover border-2 border-[#1F1A17]" />
                      )
                    )}
                    <p className="font-retro-body text-xs text-[#4D433C]">{item.description}</p>
                    <span className="font-retro-mono text-[10px] text-[#4D433C] block">
                      Shared by {item.author_name || 'Organizer'} {item.decor_style ? `• ${item.decor_style}` : ''}
                    </span>
                  </Card>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: TESTIMONIALS & VERIFIED REVIEWS */}
      {activeTab === 'reviews' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <Card className="lg:col-span-4 p-5 space-y-3">
            <div className="flex items-center gap-2 pb-2 border-b-2 border-[#1F1A17]">
              <Star size={16} aria-hidden="true" />
              <h2 className="font-pixel text-[18px] font-bold text-[#1F1A17] leading-none">
                Write Review / Testimonial
              </h2>
            </div>
            <form onSubmit={handleReviewSubmit} className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <Select
                  aria-label="Review target"
                  value={revTarget}
                  onChange={(e) => setRevTarget(e.target.value as 'platform' | 'vendor')}
                >
                  <option value="platform">Platform Review</option>
                  <option value="vendor">Vendor Review</option>
                </Select>
                <Select aria-label="Rating" value={revRating} onChange={(e) => setRevRating(e.target.value)}>
                  <option value="5">5 Stars</option>
                  <option value="4">4 Stars</option>
                  <option value="3">3 Stars</option>
                  <option value="2">2 Stars</option>
                  <option value="1">1 Star</option>
                </Select>
              </div>
              {revTarget === 'vendor' && (
                <Input
                  aria-label="Vendor name"
                  placeholder="Vendor business name"
                  value={revVendorName}
                  onChange={(e) => setRevVendorName(e.target.value)}
                />
              )}
              <Select aria-label="Verify with event" value={revEventId} onChange={(e) => setRevEventId(e.target.value)}>
                <option value="">No linked event (unverified)</option>
                {events.map((ev) => (
                  <option key={ev.id} value={ev.id}>Verify via: {ev.name}</option>
                ))}
              </Select>
              <Input
                aria-label="Review headline"
                placeholder="Headline"
                value={revTitle}
                onChange={(e) => setRevTitle(e.target.value)}
              />
              <Textarea
                aria-label="Written feedback"
                rows={3}
                placeholder="Share your honest experience..."
                value={revComment}
                onChange={(e) => setRevComment(e.target.value)}
              />
              <label className="flex items-center gap-2 font-retro-mono text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={revIsTestimonial}
                  onChange={(e) => setRevIsTestimonial(e.target.checked)}
                />
                Feature as Customer Testimonial (requires verified event)
              </label>
              <Button type="submit" disabled={submittingRev} className="w-full">
                Submit Review
              </Button>
            </form>
          </Card>

          <div className="lg:col-span-8 space-y-3">
            {reviews.length === 0 ? (
              <EmptyState
                title="No customer reviews yet"
                description="Orchestrix never seeds fake reviews. Organizers with real events earn a Verified Event badge."
              />
            ) : (
              reviews.map((rev) => (
                <Card key={rev.id} className="p-4 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="default" font="mono">{rev.rating}/5</Badge>
                      <Badge variant="outline" font="mono">{rev.target_type}</Badge>
                      {rev.is_verified_customer && (
                        <Badge variant="success" font="mono">Verified Event</Badge>
                      )}
                      {rev.is_testimonial && (
                        <Badge variant="secondary" font="mono">Testimonial</Badge>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleReportReview(rev.id)}
                      className="inline-flex items-center gap-1 font-retro-mono text-[11px] text-[#4D433C] hover:text-[#D93A2B] cursor-pointer"
                    >
                      <Flag size={11} aria-hidden="true" />
                      Report
                    </button>
                  </div>
                  <h3 className="font-pixel text-[18px] font-bold text-[#1F1A17]">{rev.title}</h3>
                  {rev.vendor_name && (
                    <span className="font-retro-mono text-xs text-[#4D433C] block">Vendor: {rev.vendor_name}</span>
                  )}
                  <p className="font-retro-body text-sm text-[#1F1A17]">{rev.comment}</p>
                  <span className="font-retro-mono text-[10px] text-[#4D433C] block">
                    By {rev.author_name || 'Organizer'}
                  </span>
                </Card>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 4: SUCCESS STORIES */}
      {activeTab === 'stories' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <Card className="lg:col-span-4 p-5 space-y-3">
            <div className="flex items-center gap-2 pb-2 border-b-2 border-[#1F1A17]">
              <Award size={16} aria-hidden="true" />
              <h2 className="font-pixel text-[18px] font-bold text-[#1F1A17] leading-none">
                Submit Success Story
              </h2>
            </div>
            <form onSubmit={handleStorySubmit} className="space-y-2.5">
              <Input placeholder="Story title" value={storyTitle} onChange={(e) => setStoryTitle(e.target.value)} />
              <div className="grid grid-cols-2 gap-2">
                <Select value={storyType} onChange={(e) => setStoryType(e.target.value)}>
                  <option value="wedding">Wedding</option>
                  <option value="birthday">Birthday</option>
                  <option value="corporate">Corporate</option>
                  <option value="college_fest">College Event</option>
                </Select>
                <Input placeholder="Budget range" value={storyBudget} onChange={(e) => setStoryBudget(e.target.value)} />
              </div>
              <Input placeholder="Services used" value={storyServices} onChange={(e) => setStoryServices(e.target.value)} />
              <Textarea rows={2} placeholder="Challenges faced" value={storyChallenges} onChange={(e) => setStoryChallenges(e.target.value)} />
              <Textarea rows={2} placeholder="Solutions applied" value={storySolutions} onChange={(e) => setStorySolutions(e.target.value)} />
              <Textarea rows={2} placeholder="Final outcome" value={storyOutcome} onChange={(e) => setStoryOutcome(e.target.value)} />
              <Button type="submit" disabled={submittingStory} className="w-full">
                Submit Story
              </Button>
            </form>
          </Card>

          <div className="lg:col-span-8 space-y-3">
            {stories.length === 0 ? (
              <EmptyState
                title="No success stories published yet"
                description="Share how you solved a real event budget or scheduling challenge."
              />
            ) : (
              stories.map((st) => (
                <Card key={st.id} className="p-5 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline" font="mono">{st.event_type}</Badge>
                    <Badge variant="secondary" font="mono">{st.budget_range}</Badge>
                    <Badge variant={st.moderation_status === 'approved' ? 'success' : 'outline'} font="mono">
                      {st.moderation_status}
                    </Badge>
                  </div>
                  <h3 className="font-pixel text-[20px] font-bold text-[#1F1A17]">{st.title}</h3>
                  <p className="font-retro-mono text-xs text-[#4D433C]">Services: {st.services_used}</p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1 text-xs font-retro-body">
                    <div className="p-2.5 border-2 border-[#1F1A17] bg-[#F3E9D7]">
                      <strong className="block font-retro-mono text-[10px] uppercase">Challenge</strong>
                      {st.challenges}
                    </div>
                    <div className="p-2.5 border-2 border-[#1F1A17] bg-[#F3E9D7]">
                      <strong className="block font-retro-mono text-[10px] uppercase">Solution</strong>
                      {st.solutions}
                    </div>
                    <div className="p-2.5 border-2 border-[#1F1A17] bg-[#A8D5A2]/40">
                      <strong className="block font-retro-mono text-[10px] uppercase">Outcome</strong>
                      {st.outcome}
                    </div>
                  </div>
                </Card>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 5: FEEDBACK, FAQS & SUPPORT TRACKING */}
      {activeTab === 'support' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-6 space-y-5">
            <Card className="p-5 space-y-3">
              <div className="flex items-center gap-2 pb-2 border-b-2 border-[#1F1A17]">
                <HelpCircle size={16} aria-hidden="true" />
                <h2 className="font-pixel text-[18px] font-bold text-[#1F1A17] leading-none">
                  Frequently Asked Questions
                </h2>
              </div>
              <div className="space-y-3">
                {faqs.map((f) => (
                  <div key={f.id} className="p-3 border-2 border-[#1F1A17] bg-[#F3E9D7] space-y-1">
                    <span className="font-retro-mono text-[10px] uppercase text-[#4D433C]">{f.category}</span>
                    <p className="font-retro-body text-sm font-bold text-[#1F1A17]">{f.question}</p>
                    <p className="font-retro-body text-xs text-[#4D433C]">{f.answer}</p>
                  </div>
                ))}
              </div>
            </Card>
          </div>

          <div className="lg:col-span-6 space-y-5">
            <Card className="p-5 space-y-3">
              <div className="flex items-center gap-2 pb-2 border-b-2 border-[#1F1A17]">
                <MessageSquare size={16} aria-hidden="true" />
                <h2 className="font-pixel text-[18px] font-bold text-[#1F1A17] leading-none">
                  Submit Support Request, Complaint, or Suggestion
                </h2>
              </div>
              <form onSubmit={handleSupportSubmit} className="space-y-3">
                <Select
                  aria-label="Request type"
                  value={supType}
                  onChange={(e) => setSupType(e.target.value as 'support' | 'complaint' | 'suggestion')}
                >
                  <option value="support">Support Request</option>
                  <option value="complaint">Complaint</option>
                  <option value="suggestion">Feature Suggestion</option>
                </Select>
                <Input placeholder="Subject" value={supSubject} onChange={(e) => setSupSubject(e.target.value)} />
                <Textarea rows={3} placeholder="Details..." value={supDesc} onChange={(e) => setSupDesc(e.target.value)} />
                <Button type="submit" disabled={submittingSup}>
                  Submit Ticket
                </Button>
              </form>
            </Card>

            <Card className="p-5 space-y-3">
              <h3 className="font-pixel text-[18px] font-bold text-[#1F1A17]">
                Your Tracked Requests ({supportList.length})
              </h3>
              {supportList.length === 0 ? (
                <p className="font-retro-body text-xs text-[#4D433C]">No support tickets or suggestions submitted yet.</p>
              ) : (
                <ul className="space-y-2">
                  {supportList.map((t) => (
                    <li key={t.id} className="p-3 border-2 border-[#1F1A17] bg-[#F3E9D7] space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <Badge variant="outline" font="mono">{t.request_type}</Badge>
                        <Badge variant={t.status === 'resolved' ? 'success' : 'secondary'} font="mono">{t.status}</Badge>
                      </div>
                      <p className="font-retro-body text-sm font-bold text-[#1F1A17]">{t.subject}</p>
                      <p className="font-retro-body text-xs text-[#4D433C]">{t.description}</p>
                      {t.admin_notes && (
                        <p className="font-retro-mono text-[11px] text-[#1F1A17]">Admin response: {t.admin_notes}</p>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        </div>
      )}

      {/* TAB 6: ADMIN MODERATION */}
      {activeTab === 'moderation' && user?.is_admin && (
        <div className="space-y-5">
          <Card className="p-5 space-y-4">
            <div className="flex items-center gap-2 pb-2 border-b-2 border-[#1F1A17]">
              <Shield size={17} aria-hidden="true" />
              <h2 className="font-pixel text-[20px] font-bold text-[#1F1A17] leading-none">
                Moderation Queue
              </h2>
            </div>

            <div className="space-y-3">
              <h3 className="font-retro-mono text-xs font-bold uppercase">Pending Gallery ({gallery.filter((g) => g.moderation_status === 'pending').length})</h3>
              {gallery
                .filter((g) => g.moderation_status === 'pending')
                .map((g) => (
                  <div key={g.id} className="p-3 border-2 border-[#1F1A17] bg-[#F3E9D7] flex flex-wrap items-center justify-between gap-2">
                    <span className="font-retro-body text-sm font-bold">{g.title}</span>
                    <div className="flex gap-2">
                      <Button size="sm" onClick={() => api.moderateGallery(g.id, 'approved').then(loadAll)}>
                        <CheckCircle2 size={12} aria-hidden="true" /> Approve
                      </Button>
                      <Button size="sm" variant="destructive" onClick={() => api.moderateGallery(g.id, 'rejected').then(loadAll)}>
                        Reject
                      </Button>
                    </div>
                  </div>
                ))}

              <h3 className="font-retro-mono text-xs font-bold uppercase pt-2">
                Flagged Reviews ({reviews.filter((r) => r.moderation_status === 'flagged' || r.report_count > 0).length})
              </h3>
              {reviews
                .filter((r) => r.moderation_status === 'flagged' || r.report_count > 0)
                .map((r) => (
                  <div key={r.id} className="p-3 border-2 border-[#D93A2B] bg-[#D93A2B]/10 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-retro-body text-sm font-bold block">{r.title}</span>
                      <span className="font-retro-mono text-xs text-[#4D433C]">
                        Reports: {r.report_count} {r.report_reason ? `• ${r.report_reason}` : ''}
                      </span>
                    </div>
                    <div className="flex gap-2">
                      <Button size="sm" onClick={() => api.moderateReview(r.id, { status: 'approved', clear_reports: true }).then(loadAll)}>
                        Restore
                      </Button>
                      <Button size="sm" variant="destructive" onClick={() => api.moderateReview(r.id, { status: 'hidden' }).then(loadAll)}>
                        Hide
                      </Button>
                    </div>
                  </div>
                ))}
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
