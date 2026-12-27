'use client';
import { DataPagination } from '@aqar/ui/data-workspace';
import { DataCard, FilterCard, SectionCard, SummaryCard, SummaryGrid, usePagedList } from '@aqar/ui/workspace';
import { useState } from 'react';
import { Button, FormField, Input, SearchInput, Select, StatusText } from '@aqar/ui/primitives';
import { Badge, Table, TBody, TD, TH, THead, TR } from '@aqar/ui/controls';
import { Alert, FormRows, Grid, Meta, MetaItem, Page, Stack, Toolbar } from '@aqar/ui/layout';
import { useI18n } from '@aqar/i18n';

/**
 * The proof page.
 *
 * The regions stand in the order every screen keeps: header, summary, filters, records, pagination.
 * There is not one `className` in this file. Everything on it is the page kit, and the
 * page kit is the tokens and the primitives. That is the promise the layer makes: a new
 * screen written from these looks like every other screen without anybody styling it,
 * and `scripts/check-style-layer.mjs` keeps it that way.
 */
export function StyleGuideView() {
  const { t, locale } = useI18n();
  const [search, setSearch] = useState('');
  const [period, setPeriod] = useState('month');

  const stages = [
    { name: t('style.rowProspect'), owner: t('style.ownerTeam'), stage: 'prospect', value: '42' },
    { name: t('style.rowQualified'), owner: t('style.ownerOwner'), stage: 'qualified', value: '18' },
    { name: t('style.rowWon'), owner: t('style.ownerTeam'), stage: 'won', value: '7' },
  ];

  const shown = stages.filter((row) => row.name.toLowerCase().includes(search.trim().toLowerCase()));
  const { rows, pagination } = usePagedList(shown, 15, search);

  return (
    <Page title={t('style.title')} description={t('style.description')}>
      <SummaryGrid label={t('style.title')}>
        <SummaryCard label={t('style.statProspects')} value="124" share={68} tone="info" />
        <SummaryCard label={t('style.statQualified')} value="42" share={34} tone="success" />
        <SummaryCard label={t('style.statOverdue')} value="6" share={12} tone="warning" />
        <SummaryCard label={t('style.statStale')} value="3" share={6} tone="error" />
      </SummaryGrid>

      <FilterCard search={<SearchInput aria-label={t('common.search')} placeholder={t('common.search')} value={search} onChange={setSearch} />}>
        <Select value={period} onValueChange={setPeriod} aria-label={t('style.periodLabel')}>
          <option value="week">{t('style.periodWeek')}</option>
          <option value="month">{t('style.periodMonth')}</option>
        </Select>
      </FilterCard>

      <DataCard title={t('style.tableTitle')} count={shown.length}>
        <Table>
          <THead>
            <TR>
              <TH>{t('style.colName')}</TH>
              <TH>{t('style.colOwner')}</TH>
              <TH>{t('style.colStage')}</TH>
              <TH>{t('style.colValue')}</TH>
            </TR>
          </THead>
          <TBody>
            {rows.map((row) => (
              <TR key={row.name}>
                <TD>{row.name}</TD>
                <TD>{row.owner}</TD>
                <TD>
                  <Badge tone={row.stage === 'won' ? 'success' : row.stage === 'qualified' ? 'info' : 'neutral'}>
                    {row.stage === 'won'
                      ? t('style.stageWon')
                      : row.stage === 'qualified'
                        ? t('style.stageQualified')
                        : t('style.stageProspect')}
                  </Badge>
                </TD>
                <TD>{row.value}</TD>
              </TR>
            ))}
          </TBody>
        </Table>
      </DataCard>
      <DataPagination {...pagination} locale={locale} />

      <Grid columns={2}>
        <SectionCard title={t('style.formTitle')}>
          <FormRows>
            <FormField label={t('style.fieldName')} required>
              <Input defaultValue="" />
            </FormField>
            <FormField label={t('style.fieldOwner')}>
              <Input defaultValue="" />
            </FormField>
          </FormRows>
          <Toolbar end={<StatusText tone="neutral">{t('style.formHint')}</StatusText>}>
            <Button size="sm">{t('style.formSave')}</Button>
          </Toolbar>
        </SectionCard>

        <SectionCard title={t('style.metaTitle')}>
          <Meta columns={2}>
            <MetaItem label={t('style.colOwner')} value={t('style.ownerOwner')} />
            <MetaItem label={t('style.colStage')} value={t('style.stageQualified')} />
            <MetaItem label={t('style.colValue')} value="18" />
            <MetaItem label={t('style.periodLabel')} value={t('style.periodMonth')} />
          </Meta>
          <Stack space="loose">
            <Alert tone="success" title={t('style.noticeSuccess')}>
              {t('style.noticeBody')}
            </Alert>
            <Alert tone="warning">{t('style.noticeWarning')}</Alert>
            <Alert tone="error">{t('style.noticeError')}</Alert>
          </Stack>
        </SectionCard>
      </Grid>
    </Page>
  );
}
