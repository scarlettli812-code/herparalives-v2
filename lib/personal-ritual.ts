import type { Dimension } from "./dimensions.ts";

export const ROUNDS = ["看见渴望", "看见资源与边界", "看见新的可能"] as const;
type Card = [id: string, name: string, english: string, symbol: string, meaning: string, reading: string, prompt: string, rounds: number[]];
const library: Record<Dimension, Card[]> = {
  stability: [
    ["roots","根基","Roots","⌂","坚实的起点","走得远的人，也需要有一处能够停留和恢复的地方。","哪一件平凡的小事让你觉得脚下有地？",[1]],
    ["resources","资源","Resources","⊞","已在手中","有些支持因为太习惯而没有被算进自己的选择里。","谁或什么已经在提供你可以主动使用的支持？",[1,2]],
    ["trust","信任","Trust","∞","可以依靠的联系","信任可以从一次足够小、失败也承受得起的托付开始。","你愿意把哪一件小事交给谁一起完成？",[1]],
    ["unknown","未知","Unknown","☾","尚未看见的部分","未知可以先作为一个等待观察的问题留在纸上。","哪个未知能通过一次很小的尝试变得清楚？",[2]],
    ["safety","安全感","Safety","⊙","允许喘息的空间","安全感有时来自知道自己仍然可以回来。","你需要保留哪条退路，才愿意向前一步？",[0,1]],
  ],
  freedom: [
    ["choice","选择","Choice","⋔","可以承担的取舍","在几种都说得通的生活里，你可以先决定愿意承担哪种代价。","哪一种代价对你来说更值得承担？",[0,2]],
    ["boundary","边界","Boundary","▱","决定什么能进入生活","说清楚自己能给到哪里，也能让关系知道如何继续。","哪一样东西是你不愿意拿来交换的？",[1]],
    ["courage","勇气","Courage","⚑","带着犹豫靠近","愿意承认自己仍有顾虑，可以让迈出的那一步更诚实。","如果允许害怕存在，你还想试哪一步？",[0,2]],
    ["possibility","可能性","Possibility","✢","选项之外的空间","有时可以先调整两个选项都默认成立的一个条件。","改变哪个条件，会让你多看见一条路？",[2]],
    ["release","放下","Release","↝","收回付出的力气","已经为一件事投入很多，仍然可以重新问它是否值得继续。","有什么承诺已完成了它曾经的作用？",[1,2]],
  ],
  achievement: [
    ["meaning","意义","Meaning","✧","被自己认可的用处","一个时刻是否有意义，有时可以从你愿意为谁停下来判断。","哪一次忙碌过后，你仍然觉得这一天值得？",[0]],
    ["passion","热爱","Passion","♨","愿意再次回来的地方","热爱可能是一种反复出现的好奇，哪怕每次只占周末一个小时。","你愿意用什么小行动验证自己还喜欢它？",[0,2]],
    ["growth","成长","Growth","⇡","比从前多一种做法","成长也可以是终于知道何时向别人求助。","什么事你现在可以换一种更省力的做法？",[1,2]],
    ["recognition","认可","Recognition","✺","愿意接受的看见","不同人的认可，容易让你朝向不同的生活。","谁的判断对你重要，你看重其中哪一点？",[0,1]],
    ["creation","创造","Creation","✣","做一个可试的小样","当一种生活还说不清楚，可以先做出它的一小部分见见光。","你想把哪个想法做成一个能被试用的小样？",[2]],
  ],
  relationship: [
    ["connection","连接","Connection","⋈","可以说出需要","一次具体的求助能让对方知道怎样靠近你。","你最希望谁问你一句什么？",[0,1]],
    ["distance","距离","Distance","⋯","彼此能呼吸的空隙","调整相处的距离，可能让两个人都有余力继续相爱。","怎样的靠近和独处比例适合此刻的你？",[1]],
    ["giving","给予","Giving","♧","有余力的照顾","留一点力气给自己，你也许能更长久地履行重视的责任。","你愿意继续给予什么，又希望谁分担什么？",[1]],
    ["acceptance","接纳","Acceptance","◒","允许感受同时存在","亲近、疲惫、感激和生气，可以来自同一段关系。","哪两种看似矛盾的感受可以先一起被听见？",[0,1]],
    ["independence","独立","Independence","◈","能在关系里行动","拥有自己的支持来源，会让留下或离开都更多出一点余地。","你想在关系之外为自己建立什么支持？",[1,2]],
  ],
  self: [
    ["desire","渴望","Desire","☼","真实想要的日常","把向往放进一个普通星期二，才看得见它需要什么。","如果渴望实现，你的星期二会怎么过？",[0]],
    ["identity","身份","Identity","◐","可以重新理解的角色","一种身份有很多活法，它还可以随着生活改变。","你想怎样重新理解你正在扮演的一个角色？",[0,2]],
    ["authenticity","真实","Authenticity","◇","自己认可的存在方式","有时候想改变的是每天如何表达真实的喜恶。","如果暂时不用回应期待，你希望怎么生活？",[0]],
    ["permission","允许","Permission","◌","留一点尝试空间","你可以在不知道结果时先给自己一段有限的尝试时间。","哪个念头值得被允许存在一个星期？",[0,2]],
    ["awareness","觉察","Awareness","◎","看见选择前的一刻","一次停顿有机会让习惯动作和真正想要的东西分开。","想到这个岔路口时，你最先留意到什么感受？",[1,2]],
  ],
};

export const INSPIRATION_CARDS = Object.entries(library).flatMap(([dimension, cards]) =>
  cards.map(([id, name, english, symbol, meaning, reading, prompt, rounds]) =>
    ({ id, name, english, symbol, meaning, reading, prompt, rounds, dimension: dimension as Dimension })));
export function drawOptions(round: number, seen: readonly string[], count = 3) {
  const pool = INSPIRATION_CARDS.filter((card) => !seen.includes(card.id) && (round >= ROUNDS.length || card.rounds.includes(round)));
  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, count);
}
