import { useState } from 'react';
import { Button, FormField, Input, StatusText, Textarea } from '../../components/ui/Primitives';
import { useI18n } from '../../i18n/I18nContext';
import { updatePost, type SocialPost } from '../../services/socialService';
import { socialErrorText } from './socialErrors';
import { SocialNotice } from './SocialNotice';

/**
 * One post, open for editing.
 *
 * The words are his: the caption, the headline, the hashtags, the file URL that will actually be
 * published. The design brief and the video brief are the model's suggestions, and he can change
 * them too, because the person who will design the picture is reading this box, not the model.
 */
export function PostEditor({ post, onSaved }: { post: SocialPost; onSaved: (post: SocialPost) => void }) {
  const { t } = useI18n();
  const [headline, setHeadline] = useState(post.headline ?? '');
  const [caption, setCaption] = useState(post.caption ?? '');
  const [hashtags, setHashtags] = useState(post.hashtags ?? '');
  const [mediaUrl, setMediaUrl] = useState(post.mediaUrl ?? '');
  const [date, setDate] = useState(post.date);
  const [time, setTime] = useState(post.time);
  const [overlay, setOverlay] = useState(post.designBrief.overlayText ?? '');
  const [palette, setPalette] = useState(post.designBrief.palette ?? '');
  const [layout, setLayout] = useState(post.designBrief.layout ?? '');
  const [assetNote, setAssetNote] = useState(post.designBrief.assetNote ?? '');
  const [hook, setHook] = useState(post.videoBrief.hook ?? '');
  const [shots, setShots] = useState((post.videoBrief.shots ?? []).join('\n'));
  const [voiceover, setVoiceover] = useState(post.videoBrief.voiceover ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const locked = post.status === 'published';

  const save = async () => {
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      const response = await updatePost({
        id: post.id,
        headline,
        caption,
        hashtags,
        mediaUrl,
        date,
        time,
        designBrief: { palette, layout, overlayText: overlay, assetNote },
        videoBrief: {
          hook,
          shots: shots.split('\n').map((line) => line.trim()).filter(Boolean),
          onScreenText: post.videoBrief.onScreenText ?? [],
          voiceover,
          durationSeconds: post.videoBrief.durationSeconds ?? 0,
        },
      });
      onSaved(response.post);
      setSaved(true);
    } catch (err) {
      setError(socialErrorText(t, err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      {post.pain && (
        <div className="rounded-lg border border-[var(--border)] bg-[var(--canvas)] p-3 text-xs leading-6 text-[var(--muted-foreground)]">
          <div className="font-medium text-[var(--foreground)]">{t('social.post.answers')}: {post.pain.title}</div>
          <div>«{post.pain.quote}»</div>
          <a className="underline" href={post.pain.source} target="_blank" rel="noreferrer">
            {t('social.post.source')}
          </a>
        </div>
      )}
      {post.error && <StatusText tone="error" wrap>{post.error}</StatusText>}
      {error && <SocialNotice tone="error">{error}</SocialNotice>}
      {saved && <StatusText tone="success">{t('social.post.saved')}</StatusText>}

      <FormField label={t('social.post.headline')}>
        <Input value={headline} onChange={(event) => setHeadline(event.target.value)} disabled={locked} />
      </FormField>
      <FormField label={t('social.post.caption')}>
        <Textarea rows={6} value={caption} onChange={(event) => setCaption(event.target.value)} disabled={locked} />
      </FormField>
      <FormField label={t('social.post.hashtags')}>
        <Input value={hashtags} onChange={(event) => setHashtags(event.target.value)} disabled={locked} />
      </FormField>
      <div className="grid gap-3 sm:grid-cols-3">
        <FormField label={t('social.post.date')}>
          <Input type="date" value={date} onChange={(event) => setDate(event.target.value)} disabled={locked} />
        </FormField>
        <FormField label={t('social.post.time')}>
          <Input type="time" value={time} onChange={(event) => setTime(event.target.value)} disabled={locked} />
        </FormField>
        <FormField label={t('social.post.media')}>
          <Input value={mediaUrl} onChange={(event) => setMediaUrl(event.target.value)} placeholder="https://…" disabled={locked} />
        </FormField>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <div className="space-y-2 rounded-lg border border-[var(--border)] p-3">
          <div className="text-xs font-semibold text-[var(--foreground)]">{t('social.post.design')}</div>
          <FormField label={t('social.post.overlay')}>
            <Input value={overlay} onChange={(event) => setOverlay(event.target.value)} />
          </FormField>
          <FormField label={t('social.post.palette')}>
            <Input value={palette} onChange={(event) => setPalette(event.target.value)} />
          </FormField>
          <FormField label={t('social.post.layout')}>
            <Textarea rows={2} value={layout} onChange={(event) => setLayout(event.target.value)} />
          </FormField>
          <FormField label={t('social.post.asset')}>
            <Input value={assetNote} onChange={(event) => setAssetNote(event.target.value)} />
          </FormField>
        </div>
        <div className="space-y-2 rounded-lg border border-[var(--border)] p-3">
          <div className="text-xs font-semibold text-[var(--foreground)]">{t('social.post.video')}</div>
          <FormField label={t('social.post.hook')}>
            <Input value={hook} onChange={(event) => setHook(event.target.value)} />
          </FormField>
          <FormField label={t('social.post.shots')}>
            <Textarea rows={3} value={shots} onChange={(event) => setShots(event.target.value)} />
          </FormField>
          <FormField label={t('social.post.voiceover')}>
            <Textarea rows={2} value={voiceover} onChange={(event) => setVoiceover(event.target.value)} />
          </FormField>
        </div>
      </div>

      {!locked && (
        <Button onClick={() => void save()} loading={busy}>
          {t('social.post.save')}
        </Button>
      )}
    </div>
  );
}
