// Simulated model outputs for deterministic schema, path, and end-to-end checks.
import { type Creation } from "../../lib/personal-creation.ts";
import { type Blueprint, type GeneratedChapter, endingRequirements, graphContract } from "../../lib/personal-generation.ts";

const cases = [
  { category: "职业与发展", name: "许知遥", occupation: "社区图书馆馆员", setting: "她收到一份流动阅读项目的邀约，交通和工作时间都要重新计算。",
    question: "我想探索工作稳定与创造空间如何共存。", project: "流动阅读试点", anchor: "馆里的固定班次", partner: "同事陆晴" },
  { category: "亲密关系", name: "周岑", occupation: "插画师", setting: "伴侣提出一起搬家，她开始盘点创作空间、租金与独处时间。",
    question: "我想探索亲近与独处之间可以怎样协商。", project: "同住试行", anchor: "原来的工作室", partner: "伴侣沈禾" },
  { category: "人生转折", name: "沈未央", occupation: "城市公交调度员", setting: "旧站即将撤并，一位同行邀请她把经验用在无障碍路线。",
    question: "当熟悉的生活改变，我能怎样试探下一步？", project: "无障碍路线试点", anchor: "既有排班与收入", partner: "同行程宁" },
] as const;

export function simulatedGeneration(index: number) {
  const c = cases[index];
  const creation: Creation = {
    category: c.category, originalQuestion: c.question, explorationTheme: c.question, preferences: [3, 3, 2, 5],
    profile: { name: c.name, portrait: index === 1 ? "moon" : index === 2 ? "dawn" : "tarot", age: "三十岁上下",
      occupation: c.occupation, stage: "正在重新安排下一年的生活", situation: c.setting, relations: c.partner,
      resources: "可以调动的半天时间，以及愿意先听一听的同伴。", constraints: "本月能用的额外时间只有两个周末。",
      fixedFacts: "她需要维持现有的基本开支，并且不会用借款维持试行。"},
  };
  const titles = ["桌上的那封信", "两份日程", "出现的缺口", "把条件说清", "下个星期二"];
  const events = [
    "她在日历边上写下两次空白，把要问的问题留到下班后。",
    "她把两张日程平摊在窗边，逐项算过出门和回来的时间。",
    "周五傍晚她发现名单少了一栏，索性把几次真实来回记在同一张纸上。",
    "对方把原方案重新读了一遍，她停下来问，谁可以在她没空时接住下一步。",
    "隔了一周，她把新日程贴到门后，给第二天的自己留出了一段空白。",
  ];
  const endingCopy = [
    ["把边界写进日程", `她继续维持${c.anchor}，也给${c.project}安排一次月底回看。留出的时间让她能继续试，但做出来的范围会比原来小。`],
    ["把事情交给两个人", `她与${c.partner}约定轮换，把复杂的工作交出去一部分。这个分工能否撑过最忙的那一周，还需要观察。`],
    ["先留出一扇门", `她暂缓${c.project}，也留下了重新联系的时间。失去的是眼前的窗口，保留的是重新挑选条件的余地。`],
    ["一次有日期的暂停", `她记下${c.project}最难承担的部分，和对方约定下月再谈。暂停使生活重新安稳一点，也让一些难题留到了下个月。`],
    ["留在试行期", `她暂时保留${c.anchor}，也没有给试行做长期承诺。重复几次之后，她才会知道自己更舍不得哪一种安排。`],
  ];
  const blueprint: Blueprint = {
    title: `在${c.project}开始以前`, conflict: c.question, closingQuestion: "什么条件值得被留在下一张日历上？",
    routes: ["保留基础，划出可复查的试点时间", "向关系中寻找可以承担的分工", "设定暂停条件并保留再次进入的机会"],
    chapters: titles.map((title, i) => ({
      title, timeline: `第${i + 1}周`, sharedFacts: creation.profile.fixedFacts, events: events[i],
      continuity: "共享场景不预设上一章选项的结果", payoff: "以条件文本呈现上一章实际选项如何改变下一周。",
    })),
    endings: endingCopy.map(([title, text], i) => ({
      id: `ending-${i + 1}`, title, text, requires: endingRequirements[i], fallback: i === 4,
      gains: [i === 1 ? "得到可以轮换的支持" : "找到一种现在承担得起的节奏"],
      losses: [i === 0 ? "缩小这次尝试的范围" : "放弃一部分立即兑现的机会"],
      unresolved: [i === 2 ? "下个月是否还有重启的条件" : "下一次条件变化时如何分工"],
    })),
  };
  const prompts = ["她要先确认什么？", "她愿意怎样试一次？", "这一处安排还能怎么改？", "她怎样定下这一周的约定？"];
  const actions = [
    [`保留${c.anchor}，另问一个试行时段`, `请${c.partner}一起核算时间`, "先回复暂缓，并约个再联系的日期"],
    ["先做一轮短试，写下实际用时", "划出一段暂不使用的时间", "把写满的安排临时撤掉一项"],
    ["问对方能着手做的具体部分", "把需要共同到场的事分成两次", "问清暂停后还能保留的机会"],
    ["给试行设定月底的检查点", "确认轮换安排并留下备份", "暂缓这一阶段，留下下月的谈话时间"],
  ];
  const consequences = [
    ["她得到一个更小、可以调整的窗口。", "两人发现可交接的部分比预想多。", "对方收下了日期，保留一个待确认的位置。"],
    ["用时落在可承担的范围，她约好再记录两次。", "这段时间仍在，她把别的安排移到周三。", "当天腾出一个小时，原计划里的一项留待再议。"],
    ["具体分工比笼统的同意更容易兑现。", "两次短见面代替一次匆忙的长会。", "期限写清以后，她能看见何时需要再次表态。"],
    ["她把要观察的事情写到月底那一格。", "轮换表留出一天空档，交接人随后确认了安排。", "她寄出新日期，这次不用在当晚决定一整年。"],
  ];
  const chapters: GeneratedChapter[] = titles.map((title, chapterIndex) => ({
    id: `chapter-${chapterIndex + 1}`, title, coach: {},
    coachDefault: "这一章里，她改变了时间的安排。条件清楚之后，哪一个需要变得更容易被看见？",
    forks: graphContract(chapterIndex).map(({ id, options }, forkIndex) => ({
      id, scenes: forkIndex === 0 ? [c.setting, events[chapterIndex]]
        : [`${c.partner}推过一张空白的值班纸。她把${c.project}的截止时间抄到右上角，留着下面几行继续商量。`],
      echoes: chapterIndex > 0 && forkIndex === 0 ? graphContract(chapterIndex - 1)[3].options.map(({ sets }, i) =>
        ({ ifFlag: sets[0], text: `上周的安排还有一点余波。${consequences[3][i]}` })) : [],
      prompt: prompts[forkIndex],
      options: options.map((option, i) => ({
        ...option, text: actions[forkIndex][i], outcome: consequences[forkIndex][i],
        gain: ["可观察的试行时间", "可以分担的具体工作", "保留重新决定的余地"][i],
        cost: ["她能试的范围会变小。", "双方需要花时间磨合。", "眼前的一些机会暂时搁下。"][i],
        unknown: ["现在的节奏能否持续", "对方忙起来还能否接手", "变化后的条件是否仍可用"][i],
        intent: ["看见实际成本", "建立可用的支持", "安顿不确定的局面"][i],
        reason: ["小规模试行让她更能调整安排。", "把需要说清，关系里的支持就变具体了。", "暂缓使她失去一部分眼下能做的事。"][i],
        dimension: ["freedom", "relationship", "achievement"][i] as "freedom" | "relationship" | "achievement",
        direction: i === 2 ? "down" : "up",
        deltas: i === 0 ? { freedom: 2, stability: -1 } : i === 1 ? { relationship: 2, self: 1 } : { achievement: -2, stability: 1 },
      })),
    })),
  }));
  return { creation, blueprint, chapters };
}
