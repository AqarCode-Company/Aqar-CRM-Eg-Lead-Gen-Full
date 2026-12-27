'use client';
import { useCallback, useEffect, useState } from 'react';
import { useI18n } from '@aqar/i18n';
import { Button, Card, CardContent, CardHeader, CardTitle, FormField, Input, LoadingState, StatusText, Textarea } from '@aqar/ui/primitives';
import { ProposalSheet, formatProposalDate } from '../websites/ProposalSheet';
import { snapshotFromProposal } from '../websites/proposalSnapshot';
import { decideOffer, OfferError, openOffer, type ClientOffer } from './clientOffer';

const COPY = {
  ar: {
    title: 'عرض السعر',
    unavailable: 'الرابط ده مش متاح. ممكن يكون انتهى أو اتبعتلك غيره. كلّم الشخص اللي بعته لك.',
    failed: 'مقدرناش نفتح العرض. جرّب تاني.',
    retry: 'جرّب تاني',
    print: 'طباعة',
    decide: 'قرارك',
    name: 'اسمك',
    accept: 'أوافق على العرض',
    decline: 'مش موافق',
    reason: 'السبب',
    sendDecline: 'ابعت الرفض',
    back: 'رجوع',
    notSent: 'القرار متبعتش. جرّب تاني.',
    accepted: 'تمت الموافقة على العرض',
    declined: 'تم رفض العرض',
    by: 'بواسطة',
    final: 'القرار بيتسجل مرة واحدة باسمك ومينفعش يتغير من هنا.',
  },
  en: {
    title: 'Proposal',
    unavailable: 'This link is not available. It may have ended or been replaced. Contact the person who sent it to you.',
    failed: 'The proposal could not be opened. Try again.',
    retry: 'Try again',
    print: 'Print',
    decide: 'Your decision',
    name: 'Your name',
    accept: 'Accept the proposal',
    decline: 'Decline',
    reason: 'Reason',
    sendDecline: 'Send the refusal',
    back: 'Back',
    notSent: 'The decision was not sent. Try again.',
    accepted: 'The proposal was accepted',
    declined: 'The proposal was declined',
    by: 'By',
    final: 'The decision is recorded once, under your name, and cannot be changed from here.',
  },
};

const codeOf = (error: unknown) => (error instanceof OfferError ? error.code : 'unexpected');

export function ClientOfferView() {
  const { locale } = useI18n();
  const [token, setToken] = useState<string | null>(null);
  const [offer, setOffer] = useState<ClientOffer | null>(null);
  const [problem, setProblem] = useState<'unavailable' | 'failed' | null>(null);
  const [name, setName] = useState('');
  const [reason, setReason] = useState('');
  const [declining, setDeclining] = useState(false);
  const [sending, setSending] = useState(false);
  const [notSent, setNotSent] = useState(false);

  const load = useCallback(async (secret: string) => {
    setProblem(null);
    setOffer(null);
    try {
      setOffer(await openOffer(secret));
    } catch (error) {
      setProblem(codeOf(error) === 'link_unavailable' ? 'unavailable' : 'failed');
    }
  }, []);

  useEffect(() => {
    // A second link pasted in the same tab changes only the part after `#`, which reloads nothing.
    const read = () => {
      const secret = window.location.hash.slice(1);
      setToken(secret);
      void load(secret);
    };
    read();
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, [load]);

  const send = async (decision: 'accepted' | 'declined') => {
    if (!token) return;
    setSending(true);
    setNotSent(false);
    try {
      setOffer(await decideOffer(token, { decision, name: name.trim(), ...(decision === 'declined' ? { reason: reason.trim() } : {}) }));
    } catch (error) {
      // Someone else holding the link may have answered first: read it again and show their answer.
      if (['already_decided', 'link_unavailable'].includes(codeOf(error))) await load(token);
      else setNotSent(true);
    } finally {
      setSending(false);
    }
  };

  // The document decides the language, not the browser: it was written for this client.
  const lang = offer?.language ?? locale;
  const copy = COPY[lang];

  return (
    <main id="crm-main" lang={lang} dir={lang === 'ar' ? 'rtl' : 'ltr'} className="proposal-offer crm-stack" data-space="loose">
      <h1 className="sr-only">{copy.title}</h1>
      {problem ? (
        <>
          <StatusText wrap tone={problem === 'failed' ? 'error' : 'neutral'}>{copy[problem]}</StatusText>
          {problem === 'failed' && token !== null && <Button variant="secondary" onClick={() => void load(token)}>{copy.retry}</Button>}
        </>
      ) : !offer ? <LoadingState rows={6} /> : (
        <>
          <ProposalSheet snapshot={snapshotFromProposal(offer, offer.timeZone)} forClient />
          <Card className="card-anatomy print:hidden">
            <CardHeader><CardTitle>{copy.decide}</CardTitle></CardHeader>
            <CardContent className="card-rows">
              {offer.status !== 'issued' ? (
                <StatusText wrap tone={offer.status === 'accepted' ? 'success' : 'neutral'}>
                  {copy[offer.status]}
                  {offer.decidedBy ? ` · ${copy.by} ${offer.decidedBy}` : ''}
                  {offer.decidedAt ? ` · ${formatProposalDate(new Intl.DateTimeFormat('en-CA', { timeZone: offer.timeZone }).format(new Date(offer.decidedAt)), lang)}` : ''}
                </StatusText>
              ) : (
                <>
                  <FormField label={copy.name}>
                    <Input value={name} maxLength={160} autoComplete="name" onChange={(event) => setName(event.target.value)} />
                  </FormField>
                  {declining && (
                    <FormField label={copy.reason}>
                      <Textarea value={reason} maxLength={2000} onChange={(event) => setReason(event.target.value)} />
                    </FormField>
                  )}
                  <p className="text-sm text-[var(--muted-foreground)]">{copy.final}</p>
                  {notSent && <StatusText wrap tone="error">{copy.notSent}</StatusText>}
                  <div className="flex flex-wrap gap-[var(--space-2)]">
                    {declining ? (
                      <>
                        <Button disabled={sending || !name.trim() || !reason.trim()} onClick={() => void send('declined')}>{copy.sendDecline}</Button>
                        <Button variant="outline" disabled={sending} onClick={() => setDeclining(false)}>{copy.back}</Button>
                      </>
                    ) : (
                      <>
                        <Button disabled={sending || !name.trim()} onClick={() => void send('accepted')}>{copy.accept}</Button>
                        <Button variant="outline" disabled={sending} onClick={() => setDeclining(true)}>{copy.decline}</Button>
                      </>
                    )}
                  </div>
                </>
              )}
              <div><Button size="sm" variant="outline" onClick={() => window.print()}>{copy.print}</Button></div>
            </CardContent>
          </Card>
        </>
      )}
    </main>
  );
}
