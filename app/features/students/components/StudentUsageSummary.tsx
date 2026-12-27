import { Fragment, useId, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react';
import { useScheduleDay } from '~/hooks/useDisplayTime';
import { Trans, useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import Tooltip from 'rc-tooltip';
import 'rc-tooltip/assets/bootstrap.css';
import { FaShield } from 'react-icons/fa6';
import { SheetIcon } from '~/components/common/SheetIcon';
import { armorColors, raidArmors } from '~/components/raid/raidArmor';
import { RaidIndicators } from '~/components/raid/RaidIndicators';
import { type_translation, type_translation_sorted } from '~/components/raid/raidToString';
import type { Terrain } from '~/components/raid/teran';
import { StarRating } from '~/components/student/StarRating';
import { getLocaleShortName, type Locale } from '~/utils/i18n/config';
import { localeLink } from '~/utils/localeLink';
import type { PublicStudent, PublicSummon } from '~/utils/students/publicStudent';
import { recruitTypeLabel, recruitTypeOf } from '~/utils/students/recruitType';
import { dealerExTarget, supporterIntroEffects } from '../logic/studentCombatIntro';
import { UE_UNRATED, raidTerrains, usageHighlightStats, type UsageHighlight, type UsageSummary } from '~/utils/students/usageSummary';

export type UsageSummaryStudent = Pick<PublicStudent, 'IsLimited' | 'BulletType' | 'TacticRole' | 'Skills' | 'Summons'>;
export type StudentUsagePreview = { student: UsageSummaryStudent; summons: PublicSummon[]; summary: UsageSummary | null };

type TooltipRate = { value: string; rate: number };
type TooltipRow = TooltipRate & { label: string; starValue: number; featured: boolean };
type TooltipSection =
  | { label?: string; armor?: never; rows: TooltipRow[]; columns?: never }
  | { label?: string; armor?: string; rows: (TooltipRate & { labels: { text: string; featured: boolean }[]; sample: string; cutoff: string })[]; columns: [string, string, string, string] };
type TooltipState = [string | null, Dispatch<SetStateAction<string | null>>];
type TooltipInteraction = 'default' | 'click' | 'hover';

const terrainLabelKey = { Street: 'urban', Outdoor: 'outdoor', Indoor: 'indoor' } as const satisfies Record<Terrain, string>;
const trainingMessageSuffix = { low: 'TrainingCanWait', moderate: 'TrainingModerate', high: 'TrainingNeeded' } as const;

function TooltipRateValue({ value, rate, featured = false }: TooltipRate & { featured?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span aria-hidden="true" className="h-1 w-9 shrink-0 overflow-hidden bg-neutral-200 dark:bg-neutral-600">
        <span className={`block h-full ${featured ? 'bg-ba-btn-blue-dark dark:bg-ba-btn-blue' : 'bg-neutral-400'}`} style={{ width: `${rate * 100}%` }} />
      </span>
      <span className="min-w-[5ch] text-right">{featured ? <strong className="font-semibold">{value}</strong> : value}</span>
    </span>
  );
}

function SummaryTooltip({
  children,
  title,
  indicators,
  date,
  sections,
  empty,
  state,
  interaction,
}: {
  children: ReactNode;
  title: string;
  indicators?: ReactNode;
  date?: string;
  sections?: TooltipSection[];
  empty?: string;
  state: TooltipState;
  interaction: TooltipInteraction;
}) {
  const day = useScheduleDay();
  const id = useId();
  const [activeId, setActiveId] = state;
  const open = activeId === id;
  const setOpen = (visible: boolean) => setActiveId((current) => (visible ? id : current === id ? null : current));
  const overlay = (
    // Sized by its content: the tooltip sits inside a small trigger box (e.g. the gacha review popover), which would squeeze the table
    <div className="w-max max-w-[min(36rem,calc(100vw-2rem))] space-y-1 text-xs">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
        <p className="font-semibold">
          {indicators}
          {title}
        </p>
        {date && (
          <time dateTime={date} className="ml-auto whitespace-nowrap text-[11px] text-neutral-500 dark:text-neutral-400">
            {day(date)}
          </time>
        )}
      </div>
      {sections && (
        <div className={sections[0]?.columns ? 'space-y-3' : 'grid grid-flow-col gap-x-4'}>
          {sections.map((section) => (
            <div key={section.label ?? title}>
              {section.label && (
                <p className="flex items-center gap-1.5 font-medium">
                  {section.armor && <FaShield aria-hidden="true" className="size-3 shrink-0" style={{ color: armorColors[section.armor] }} />}
                  {section.label}
                </p>
              )}
              {section.columns ? (
                <table className="mt-1 w-full">
                  <thead className="border-b border-neutral-200 dark:border-neutral-700">
                    <tr>
                      {section.columns.map((label, index) => (
                        <th key={label} scope="col" className={`px-2 py-1 font-medium sm:whitespace-nowrap sm:px-2.5 ${index === 0 ? 'text-left' : 'text-right'}`}>
                          {label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {section.rows.map(({ labels, value, rate, sample, cutoff }) => {
                      const featured = labels.some((label) => label.featured);
                      const numericCell = 'whitespace-nowrap px-2 py-1 text-right tabular-nums sm:px-2.5';
                      return (
                        <tr key={labels[0].text} className={featured ? 'bg-neutral-100 text-neutral-900 dark:bg-white/10 dark:text-white' : 'text-neutral-600 dark:text-neutral-300'}>
                          <th scope="row" className="px-2 py-1 text-left font-normal sm:whitespace-nowrap sm:px-2.5">
                            {labels.map((label, index) => (
                              <Fragment key={label.text}>
                                {index > 0 && ' · '}
                                {label.featured ? <strong className="font-semibold">{label.text}</strong> : label.text}
                              </Fragment>
                            ))}
                          </th>
                          <td className={numericCell}>
                            <TooltipRateValue value={value} rate={rate} featured={featured} />
                          </td>
                          <td className={numericCell}>{sample}</td>
                          <td className={numericCell}>{cutoff}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              ) : section.rows.length ? (
                <dl className="grid grid-cols-[auto_auto] items-center gap-x-2 gap-y-1.5">
                  {section.rows.map(({ label, value, rate, starValue, featured }) => (
                    <Fragment key={label}>
                      <dt>
                        <span className="sr-only">{label}</span>
                        <div aria-hidden="true">
                          <StarRating n={starValue} />
                        </div>
                      </dt>
                      <dd className="whitespace-nowrap text-right tabular-nums">
                        <TooltipRateValue value={value} rate={rate} featured={featured} />
                      </dd>
                    </Fragment>
                  ))}
                </dl>
              ) : (
                <p>{empty}</p>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
  return (
    <Tooltip
      id={id}
      placement="top"
      trigger={interaction === 'click' ? ['click'] : ['hover', 'focus', 'click']}
      motion={interaction === 'default' ? undefined : { motionAppear: false, motionEnter: false, motionLeave: false }}
      visible={open}
      onVisibleChange={setOpen}
      getTooltipContainer={(node) => node.closest<HTMLElement>('[data-student-review]') ?? node.ownerDocument.body}
      overlay={overlay}
      // Follows the site theme like the other popovers; the library's default dark body ignores it
      showArrow={false}
      classNames={{ body: 'border border-neutral-300 bg-white! text-neutral-900! dark:border-neutral-700 dark:bg-neutral-900! dark:text-neutral-100!' }}
      styles={{ root: { opacity: 1 }, body: { borderRadius: 4 } }}
      destroyTooltipOnHide
    >
      <button
        type="button"
        aria-expanded={open}
        onClick={interaction === 'default' ? () => setOpen(true) : undefined}
        onPointerMove={
          interaction === 'click'
            ? (event) => {
                if (event.pointerType === 'mouse') setOpen(true);
              }
            : undefined
        }
        onKeyDown={(event) => {
          if (event.key === 'Escape' && open) {
            event.stopPropagation();
            setOpen(false);
          }
        }}
        className="inline cursor-pointer text-left underline decoration-dotted underline-offset-3"
      >
        {children}
      </button>
    </Tooltip>
  );
}

export function StudentUsageSummary({
  summary,
  student,
  summons,
  locale,
  tooltipInteraction = 'default',
  framed = true,
}: {
  summary: UsageSummary;
  student: UsageSummaryStudent;
  summons: PublicSummon[];
  locale: Locale;
  tooltipInteraction?: TooltipInteraction;
  framed?: boolean;
}) {
  const tooltipState = useState<string | null>(null);
  const { t } = useTranslation('students', { keyPrefix: 'usageSummary' });
  const { t: students } = useTranslation('students');
  const { t: game } = useTranslation('game');
  const { t: raidInfo } = useTranslation('raidInfo');
  const { t: stat } = useTranslation('stat');
  const short = getLocaleShortName(locale);
  const isPortuguese = String(locale).toLowerCase().split(/[-_]/)[0] === 'pt';
  const list = new Intl.ListFormat(locale);
  const joinNodes = (nodes: ReactNode[]) =>
    list.formatToParts(nodes.map((_, index) => String(index))).map(({ type, value }, index) => <Fragment key={index}>{type === 'element' ? nodes[Number(value)] : value}</Fragment>);
  const percentage = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 1 });
  const integer = new Intl.NumberFormat(locale);
  const count = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const type = recruitTypeOf(student.IsLimited);
  const attack = type_translation[student.BulletType as keyof typeof type_translation]?.[short] ?? student.BulletType;
  const roleKey = student.TacticRole.charAt(0).toLowerCase() + student.TacticRole.slice(1);
  const role = game(`tactic_roles.${roleKey}`, { defaultValue: student.TacticRole }).replace(/\.$/, '');
  const profileType = isPortuguese && type === '4' ? '0' : type;
  const profileValues = { type: recruitTypeLabel(profileType, (key) => game(key)), attack, role };
  const versatile =
    summary.platinumBossCount >= 5 ? (
      <SummaryTooltip state={tooltipState} interaction={tooltipInteraction} title={t('versatileEvidence', { count: summary.platinumBossCount })}>
        {t('versatile')}
      </SummaryTooltip>
    ) : null;
  const damageTarget = student.TacticRole === 'DamageDealer' ? dealerExTarget(student, summons, locale) : null;
  const supportEffects =
    student.TacticRole === 'Supporter'
      ? supporterIntroEffects(student, summons, locale).flatMap(({ key, direction, target, duringEx }) => {
          const specialLabel =
            key === 'Buff_CostChange'
              ? t('effectCostDown')
              : key === 'cardCopy'
                ? t('effectCardCopy')
                : key === 'move'
                  ? t('effectMove')
                  : key === 'heal'
                    ? t('effectHeal')
                    : key === 'dispel'
                      ? t('effectDispel')
                      : null;
          let label = specialLabel ?? stat(key, { defaultValue: '' });
          if (!label) return [];
          if (direction) label = t(direction === 'increase' ? 'effectIncrease' : 'effectDecrease', { effect: label });
          if (duringEx) label = t('effectDuringEx', { effect: label });
          const effect = (
            <>
              {key.includes('_') && <SheetIcon sheet="buff" id={key} alt="" className="mr-0.5 inline-block aspect-[47/54] h-[1.2em] align-text-bottom" />}
              {label}
            </>
          );
          return [
            <span key={label}>{target ? <Trans ns="students" i18nKey={target === 'enemy' ? 'usageSummary.effectEnemy' : 'usageSummary.effectSpecial'} components={{ effect }} /> : effect}</span>,
          ];
        })
      : [];
  const profileKey = supportEffects.length ? 'profileSupport' : damageTarget ? 'profileDealer' : 'profile';
  const profile = (
    <Trans
      ns="students"
      i18nKey={`usageSummary.${profileKey}`}
      values={{ ...profileValues, range: damageTarget ? t(damageTarget === 'aoe' ? 'damageArea' : 'damageSingle') : '' }}
      components={{
        effects: <>{joinNodes(supportEffects)}</>,
        versatile: (
          <>
            {versatile && (
              <>
                {isPortuguese ? ' ' : null}
                {versatile}
                {!isPortuguese && (short === 'ko' || short === 'en') ? ' ' : null}
              </>
            )}
          </>
        ),
      }}
    />
  );
  const gradeLabel = (grade: number) => {
    if (grade === UE_UNRATED) return t('gradeUnrated');
    return grade > UE_UNRATED ? t('gradeUe', { n: grade - UE_UNRATED }) : t('gradeStar', { n: grade });
  };
  const armorLabel = (armor: string) =>
    armor === 'Normal' ? t('armorNormal') : armor === 'Structure' ? t('armorStructure') : (type_translation_sorted[armor as keyof typeof type_translation_sorted]?.[short] ?? armor);

  const groups = new Map<string, UsageHighlight[]>();
  for (const highlight of summary.highlights) {
    const { raid, terrainSuffix } = highlight;
    const key = JSON.stringify([raid.Id, raid.Boss, terrainSuffix]);
    groups.set(key, [...(groups.get(key) ?? []), highlight]);
  }
  const hideRates = groups.size >= 5;
  const fights = [...groups.values()]
    .sort((a, b) => b.length - a.length)
    .map((highlights) => {
      const { raid, terrainSuffix } = highlights[0];
      const boss = raid.Boss === '시로&쿠로' ? '시로쿠로' : raid.Boss;
      const bossName = terrainSuffix ? `${boss}-${terrainSuffix}` : boss;
      const isGrandAssault = !!raid.Type;
      const sorted = [...highlights].sort((a, b) => Number(b.kind === 'platinum') - Number(a.kind === 'platinum'));
      const armors = [...new Set(sorted.flatMap(({ raid }) => raidArmors(raid)))];
      const terrains = [...new Set(sorted.flatMap(({ raid }) => raidTerrains(raid)))];
      const terrainLabels = terrains.map((terrain) => students(terrainLabelKey[terrain]));
      const statSection = (highlight: UsageHighlight, armor?: string): TooltipSection => {
        const rows = usageHighlightStats(highlight).map(({ keys, rate, sample, cutoff }) => ({
          labels: [...highlight.featuredKeys.filter((key) => keys.includes(key)), ...keys.filter((key) => !highlight.featuredKeys.includes(key))].map((key) => ({
            text: key === 'platinum' ? t('statPlatinum') : key === 'top' ? t('statTop') : raidInfo(key),
            featured: highlight.featuredKeys.includes(key),
          })),
          value: percentage.format(rate),
          rate,
          sample: integer.format(sample),
          cutoff: integer.format(cutoff),
        }));
        return { label: armor && armorLabel(armor), armor, rows, columns: [t('statGroup'), t('statUseRate'), t('statSample'), t('statRankCutoff')] };
      };
      if (hideRates) {
        const armorNames = isGrandAssault ? [] : raidArmors(raid).map(armorLabel);
        const title = [boss, ...armorNames, ...terrainLabels].join(' · ');
        const sections = sorted.map((highlight) => statSection(highlight, highlight.raid.Type));
        const labels = [
          ...new Set(
            sorted.flatMap((highlight) => {
              if (highlight.kind === 'difficulty') return [raidInfo(highlight.difficulty)];
              if (highlight.kind === 'top') return [t('topShort')];
              return [];
            }),
          ),
        ];
        return (
          <SummaryTooltip state={tooltipState} interaction={tooltipInteraction} title={title} date={raid.Date} sections={sections} indicators={<RaidIndicators armors={armors} terrains={terrains} />}>
            <RaidIndicators armors={armors} terrains={terrains} />
            {(armors.length > 0 || terrainLabels.length > 0) && <span className="sr-only">{list.format([...armors.map(armorLabel), ...terrainLabels])} </span>}
            {labels.length ? `${bossName} ${labels.join(' · ')}` : bossName}
          </SummaryTooltip>
        );
      }
      const entries = sorted.map((highlight) => {
        const armorType = highlight.raid.Type;
        const armorNames = raidArmors(highlight.raid).map(armorLabel);
        const title = [boss, ...armorNames, ...terrainLabels].join(' · ');
        const name = armorType ? (
          <span className="whitespace-nowrap">
            <FaShield aria-hidden="true" className="mr-0.5 inline size-3 align-[-0.0625em]" style={{ color: armorColors[armorType] }} />
            {armorLabel(armorType)}
          </span>
        ) : (
          <>
            <RaidIndicators armors={armors} terrains={terrains} />
            {(armorNames.length > 0 || terrainLabels.length > 0) && <span className="sr-only">{list.format([...armorNames, ...terrainLabels])} </span>}
            {bossName}
          </>
        );
        const rate = percentage.format(highlight.rate);
        const difficulty = highlight.kind === 'difficulty' ? raidInfo(highlight.difficulty) : undefined;
        return (
          <SummaryTooltip
            key={title}
            state={tooltipState}
            interaction={tooltipInteraction}
            title={title}
            date={highlight.raid.Date}
            sections={[statSection(highlight)]}
            indicators={<RaidIndicators armors={raidArmors(highlight.raid)} terrains={terrains} />}
          >
            <Trans ns="students" i18nKey={`usageSummary.${highlight.kind}`} values={{ rate, difficulty }} components={{ name: <>{name}</> }} />
          </SummaryTooltip>
        );
      });
      // Grand Assault armors share the boss name placed before them.
      // Two entries take a locale-specific conjunction (Korean needs the particle that fits the closing '%)'); more use the list format
      const armorList = entries.length === 2 ? <Trans ns="students" i18nKey="usageSummary.armorPair" components={{ first: entries[0], second: entries[1] }} /> : <>{joinNodes(entries)}</>;
      return isGrandAssault ? (
        <>
          <RaidIndicators armors={[]} terrains={terrains} />
          <Trans ns="students" i18nKey="usageSummary.armorGroup" values={{ boss: bossName }} components={{ entries: armorList }} />
        </>
      ) : (
        entries[0]
      );
    });

  let overview: ReactNode;
  const details: ReactNode[] = [];
  if (summary.awaitingData) overview = t('awaiting');
  else if (fights.length) {
    overview = <Trans ns="students" i18nKey="usageSummary.featured" components={{ fights: <>{joinNodes(fights)}</> }} />;
    if (type !== '2') {
      const rate = percentage.format(summary.assistRate);
      const advice = summary.recruitAdvice ?? 'assist';
      details.push(t(advice, { rate }));
    }
    if (summary.gradeDistribution.length || summary.assistGradeDistribution.length) {
      const grades = joinNodes(
        summary.grades.map(({ grade, rate }) => (
          <span className="whitespace-nowrap">
            <span aria-hidden="true" className="mr-1 inline-flex align-middle">
              <StarRating n={grade} size={16} />
            </span>
            {t('gradeRate', { label: gradeLabel(grade), rate: percentage.format(rate) })}
          </span>
        )),
      );
      const gradeCount = (distribution: UsageSummary['gradeDistribution']) => distribution.reduce((total, { count }) => total + count, 0);
      const ownedCount = gradeCount(summary.gradeDistribution);
      const borrowedCount = gradeCount(summary.assistGradeDistribution);
      const totalCount = ownedCount + borrowedCount;
      const title = t('statGradesTotal', { title: t('statGrades'), total: integer.format(totalCount) });
      // Bars are scaled to the largest rate of both columns, so they stay comparable side by side
      const maxRate = Math.max(...[...summary.gradeDistribution, ...summary.assistGradeDistribution].map(({ rate }) => rate));
      const gradeRows = (distribution: UsageSummary['gradeDistribution'], isAssist = false) => {
        const mostAppearances = Math.max(0, ...distribution.map(({ count }) => count));
        return [...distribution]
          .sort((a, b) => b.grade - a.grade)
          .map(({ grade, rate, count }) => ({
            label: gradeLabel(grade),
            value: percentage.format(rate),
            rate: rate / maxRate,
            // StarRating marks a negative value with the assist badge
            starValue: isAssist ? -grade : grade,
            featured: count === mostAppearances,
          }));
      };
      const sections = [
        { label: t('statGradesShare', { label: t('statGradesOwn'), share: percentage.format(ownedCount / totalCount) }), rows: gradeRows(summary.gradeDistribution) },
        { label: t('statGradesShare', { label: t('statGradesAssist'), share: percentage.format(borrowedCount / totalCount) }), rows: gradeRows(summary.assistGradeDistribution, true) },
      ];
      const gradeLink = (
        <SummaryTooltip state={tooltipState} interaction={tooltipInteraction} title={title} sections={sections} empty={t('statGradesEmpty')}>
          {grades.length ? grades : title}
        </SummaryTooltip>
      );
      const gradeKey = summary.grades.length === 1 ? 'grade' : 'grades';
      const trainingSuffix = summary.trainingAdvice ? trainingMessageSuffix[summary.trainingAdvice] : '';
      details.push(grades.length ? <Trans ns="students" i18nKey={`usageSummary.${gradeKey}${trainingSuffix}`} components={{ grades: <>{gradeLink}</> }} /> : gradeLink);
    }
    if (summary.showWeaponEffect) {
      // The added UE2 stats precede the slash; the existing passive follows it.
      const added = student.Skills.WeaponPassive?.Desc.split(/[\/\n]/, 1)[0] ?? '';
      const stats = [...new Set(Array.from(added.matchAll(/<b:(\w+)>/g), ([, key]) => key))];
      const effects = stats
        .map((key) => ({ key, label: key === 'ExtendBuffDuration' ? t('buffDuration') : key === 'ExtendDebuffDuration' ? t('debuffDuration') : stat(`Buff_${key}`, { defaultValue: '' }) }))
        .filter(({ label }) => label)
        .map(({ key, label }) => (
          <span key={key} className="whitespace-nowrap">
            <SheetIcon sheet="buff" id={`Buff_${key}`} alt="" className="mr-0.5 inline-block aspect-[47/54] h-[1.2em] align-text-bottom" />
            {label}
          </span>
        ));
      if (effects.length) details.push(<Trans ns="students" i18nKey="usageSummary.weaponEffect" components={{ effects: <>{joinNodes(effects)}</> }} />);
    }
  } else {
    overview = t(summary.equivalentUses < 0.1 ? 'rare' : 'noHighlight');
  }

  const frequency =
    summary.equivalentUses > 0 && summary.equivalentUses < 0.01
      ? t('tinyFrequency', { total: summary.boardCount })
      : t('frequency', { countText: count.format(summary.equivalentUses), total: summary.boardCount });
  return (
    <section className={`space-y-3 pb-4 ${framed ? 'border-b border-neutral-200 dark:border-neutral-700' : ''}`}>
      <h2 className="flex flex-wrap items-baseline gap-x-2 text-sm font-semibold">
        {t('title')}
        {!summary.awaitingData && (
          <span className="text-xs font-normal text-neutral-500 dark:text-neutral-400">
            {frequency}
            {summary.fieldingRank !== undefined && (
              <>
                {' '}
                <Link
                  to={localeLink(locale, '/charts/jp/ranking')}
                  title={t('fieldingRank')}
                  className="font-semibold italic underline decoration-dotted underline-offset-2 hover:text-blue-600 dark:hover:text-blue-400"
                >
                  #{summary.fieldingRank}
                </Link>
              </>
            )}
          </span>
        )}
      </h2>
      <p className="text-sm font-normal leading-relaxed">
        {profile}
        <br />
        {overview}
        {details.length > 0 && (
          <>
            <br />
            <span className="text-neutral-700 dark:text-neutral-300">
              {details.map((sentence, index) => (
                <Fragment key={index}>
                  {index > 0 && ' '}
                  {sentence}
                </Fragment>
              ))}
            </span>
          </>
        )}
      </p>
      {summary.recentRelease && <p className="text-xs text-neutral-500 dark:text-neutral-400">{t('fresh')}</p>}
    </section>
  );
}
