import { useState } from 'react';
import { Button, FormField, Input, Select, StatusText } from '../../components/ui/Primitives';
import { Badge, Table, TBody, TD, TH, THead, TR } from '../../components/ui/Controls';
import {
  Alert,
  FormRows,
  Grid,
  Meta,
  MetaItem,
  Page,
  Panel,
  PanelTitle,
  Stack,
  Stat,
  Toolbar,
} from '../../components/ui/Layout';
import { useI18n } from '../../i18n/I18nContext';

/**
 * The proof page.
 *
 * There is not one `className` in this file. Everything on it is the page kit, and the
 * page kit is the tokens and the primitives. That is the promise the layer makes: a new
 * screen written from these looks like every other screen without anybody styling it,
 * and `scripts/check-style-layer.mjs` keeps it that way.
 */
export function StyleGuideView() {
  const { t } = useI18n();
  const [period, setPeriod] = useState('month');

  const stages = [
    { name: t('style.rowProspect'), owner: t('style.ownerTeam'), stage: 'prospect', value: '٤٢' },
    { name: t('style.rowQualified'), owner: t('style.ownerOwner'), stage: 'qualified', value: '١٨' },
    { name: t('style.rowWon'), owner: t('style.ownerTeam'), stage: 'won', value: '٧' },
  ];

  return (
    <Page title={t('style.title')} description={t('style.description')}>
      <Grid columns={4}>
        <Stat label={t('style.statProspects')} value="١٢٤" share={68} tone="info" />
        <Stat label={t('style.statQualified')} value="٤٢" share={34} tone="success" />
        <Stat label={t('style.statOverdue')} value="٦" share={12} tone="warning" />
        <Stat label={t('style.statStale')} value="٣" share={6} tone="error" />
      </Grid>

      <Panel>
        <Toolbar
          end={
            <Select value={period} onValueChange={setPeriod} aria-label={t('style.periodLabel')}>
              <option value="week">{t('style.periodWeek')}</option>
              <option value="month">{t('style.periodMonth')}</option>
            </Select>
          }
        >
          <PanelTitle>{t('style.tableTitle')}</PanelTitle>
        </Toolbar>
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
            {stages.map((row) => (
              <TR key={row.name}>
                <TD>{row.name}</TD>
                <TD>{row.owner}</TD>
                <TD>
                  <Badge tone={row.stage === 'won' ? 'success' : row.stage === 'qualified' ? 'info' : 'neutral'}>
                    {row.stage === 'won' ? t('style.stageWon') : row.stage === 'qualified' ? t('style.stageQualified') : t('style.stageProspect')}
                  </Badge>
                </TD>
                <TD>{row.value}</TD>
              </TR>
            ))}
          </TBody>
        </Table>
      </Panel>

      <Grid columns={2}>
        <Panel>
          <PanelTitle>{t('style.formTitle')}</PanelTitle>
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
        </Panel>

        <Panel>
          <PanelTitle>{t('style.metaTitle')}</PanelTitle>
          <Meta columns={2}>
            <MetaItem label={t('style.colOwner')} value={t('style.ownerOwner')} />
            <MetaItem label={t('style.colStage')} value={t('style.stageQualified')} />
            <MetaItem label={t('style.colValue')} value="١٨" />
            <MetaItem label={t('style.periodLabel')} value={t('style.periodMonth')} />
          </Meta>
          <Stack space="loose">
            <Alert tone="success" title={t('style.noticeSuccess')}>
              {t('style.noticeBody')}
            </Alert>
            <Alert tone="warning">{t('style.noticeWarning')}</Alert>
            <Alert tone="error">{t('style.noticeError')}</Alert>
          </Stack>
        </Panel>
      </Grid>
    </Page>
  );
}
