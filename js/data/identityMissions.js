/**
 * 身分任務：由士人起，達到該身份才出現。
 * 男女共用同一條歷史判斷，稱謂、開場同個別選項字句可以不同。
 * 玩法沿用對話、批牘（成效與代價）、擇路、限時朝議、因果、史料對質。
 */

export const IDENTITY_MISSIONS = [
  {
    id: "m_shi",
    minIdentity: 2,
    rankName: "士人",
    summary: "與同門對答，分清察舉、科舉同材料範圍。",
    frames: {
      male: {
        title: "白衣上書",
        lead: "你剛能把因果講清楚。師兄要你在奏稿上應一句，揀最穩的回應。",
        speaker: "青臺師兄",
      },
      female: {
        title: "以文會友",
        lead: "你剛能把因果講清楚。師姐把信交來，要你覆一句，揀最穩的回應。",
        speaker: "青臺師姐",
      },
    },
    steps: [
      {
        engine: "dialogue",
        how: "揀最合乎史實的一句。講錯可以再答。三段都答中，這個任務才算完成。",
        lines: [
          {
            prompt: "師兄問：有人把察舉寫成科舉。奏稿最後一句怎樣寫？",
            femalePrompt: "師姐問：有人把察舉寫成科舉。覆信最後一句怎樣寫？",
            choices: [
              {
                text: "察舉重地方舉薦，科舉重考試取士，不能併成同一種制度。",
                femaleText: "覆信寫明：察舉重地方舉薦，科舉重考試取士，不能併成同一種制度。",
                good: true,
                reply: "漢代察舉靠舉薦，隋唐以後科舉才以考試為主。併成一件事，制度就講錯了。",
              },
              {
                text: "兩種完全一樣，只是改了名字。",
                good: false,
                reply: "名字不同，取士的方法也不同。",
              },
              {
                text: "兩件都是秦代焚書。",
                good: false,
                reply: "焚書是另一件事，不能用來解釋察舉或科舉。",
              },
            ],
          },
          {
            prompt: "太學教儒家經典。有人因此說全國再無邊防。你怎樣應？",
            femalePrompt: "太學教儒家經典。有人因此要你寫成全國再無邊防。你覆哪一句？",
            choices: [
              {
                text: "太學是教育制度，不能推成邊防和賦稅都消失。",
                good: true,
                reply: "漢武帝置五經博士、興太學，朝廷仍要處理邊事和財政。",
              },
              {
                text: "太學一開，邊防當日撤銷。",
                good: false,
                reply: "學校沒有把邊防撤掉。",
              },
              {
                text: "太學是明朝才有的學堂，漢代不用管。",
                good: false,
                reply: "太學在漢代已經設立，不是明朝才有。",
              },
            ],
          },
          {
            prompt: "材料只講到本郡。奏稿可以寫成全國人人如此嗎？",
            femalePrompt: "材料只講到本郡。信裡可以寫成全國人人如此嗎？",
            choices: [
              {
                text: "寫到本郡為止，並註明尚未知道其他郡。",
                femaleText: "信裡寫到本郡為止，並註明尚未知道其他郡。",
                good: true,
                reply: "範圍寫清楚，這句才穩。",
              },
              {
                text: "寫成全國人人如此、萬世不易。",
                good: false,
                reply: "一郡的材料，不能收成全國、萬世。",
              },
              {
                text: "把兩件不同年代的事併成同一日。",
                good: false,
                reply: "年代不同就要分開，不能併成同一日。",
              },
            ],
          },
        ],
      },
    ],
  },
  {
    id: "m_mag",
    minIdentity: 3,
    rankName: "初仕",
    summary: "批兩項地方措施，必須同時看見成效和代價。",
    frames: {
      male: {
        title: "縣衙批牘",
        lead: "你持文書入公門。這兩項措施要同時看見成效和代價，才可以批。",
      },
      female: {
        title: "署中批牘",
        lead: "你持文書入公門。女官批牘，標準一樣：成效和代價都要看見，才可以批。",
      },
    },
    steps: [
      {
        engine: "ledger",
        how: "先揀一項，賬頁才打開。只寫一邊的不能批。兩項都批對，這個任務才算完成。",
        rounds: [
          {
            situation: "縣裡請減本年徭役。你要批一句。",
            femaleSituation: "署裡請減本年徭役。你要批一句。",
            options: [
              {
                text: "民力稍舒，但官方能徵的力役會少，開支要一併寫上。",
                effect: "服役的人負擔減輕。",
                cost: "官方可徵的力役減少，工程要另計人手。",
                ok: true,
                note: "成效和代價都在，可以批。",
              },
              {
                text: "一減徭役，府庫自動更滿。",
                effect: "只寫府庫變滿。",
                cost: "寫成毫無減少。",
                ok: false,
                note: "少了徭役，不是府庫自動變滿。",
              },
              {
                text: "這是秦代焚書，與徭役無關，照准。",
                effect: "把事情寫錯。",
                cost: "沒有評到徭役。",
                ok: false,
                note: "焚書不是這份批牘要評的事。",
              },
            ],
          },
          {
            situation: "有人請在本地修一條灌渠。",
            options: [
              {
                text: "渠道可灌田，同時要寫徵發和工時，不能寫成一日完工、無人出力。",
                effect: "農田灌溉較方便。",
                cost: "要徵發民力，不是一日無代價完成。",
                ok: true,
                note: "有功仍要寫代價。這份賬可以批。",
              },
              {
                text: "一日建成，只有好處。",
                effect: "評語寫成立刻完工。",
                cost: "寫成毫無消耗。",
                ok: false,
                note: "灌渠不是一日建成，也不能寫成毫無代價。",
              },
              {
                text: "灌渠從未聽過，不必批。",
                effect: "連功用一起否認。",
                cost: "沒有討論負擔。",
                ok: false,
                note: "渠是可以修的。要批的是成效和代價。",
              },
            ],
          },
        ],
      },
    ],
  },
  {
    id: "m_pref",
    minIdentity: 4,
    rankName: "主政",
    summary: "一城三程：先糧，再核急報，後看學宮。",
    frames: {
      male: {
        title: "太守出巡",
        lead: "你按着地圖管一城。三程都要揀對下一站，不能把缺糧寫成豐收。",
      },
      female: {
        title: "主政出巡",
        lead: "你按着地圖管一城。三程都要揀對下一站。出巡的身份不同，要辦的事一樣。",
      },
    },
    steps: [
      {
        engine: "route",
        how: "看這次要辦的事，揀下一站。走錯可以重揀。三程都揀中，這個任務才算完成。",
        rounds: [
          {
            from: "州城",
            mission: "城中缺糧。你這位主政先去哪一站？",
            femaleMission: "城中缺糧。你出巡時先去哪一站？",
            options: [
              {
                place: "官倉",
                detail: "開倉平糶，並核對倉簿。",
                ok: true,
                note: "先處理糧，並留下可核對的簿冊。",
              },
              {
                place: "城門榜",
                detail: "寫成今年大豐收，無人挨餓。",
                ok: false,
                note: "缺糧不能改寫成豐收。",
              },
              {
                place: "邊塞",
                detail: "連夜把治所遷走，州城放棄。",
                ok: false,
                note: "一城缺糧，不是把治所遷走。",
              },
            ],
          },
          {
            from: "官倉",
            mission: "鄰境有急報，尚未核實。下一站？",
            options: [
              {
                place: "文書房",
                detail: "先對兩份塘報，再決定調不調兵。",
                ok: true,
                note: "未核實的急報，先對讀，再動兵。",
              },
              {
                place: "校場",
                detail: "不看塘報，全城皆兵。",
                ok: false,
                note: "一份未核的急報，不是立刻全城皆兵的理由。",
              },
              {
                place: "詩會",
                detail: "把急報當成詩會請柬。",
                ok: false,
                note: "塘報不是請柬。",
              },
            ],
          },
          {
            from: "文書房",
            mission: "學子請修學宮。下一站？",
            options: [
              {
                place: "學宮",
                detail: "先看學額和經費，再決定修或緩。",
                ok: true,
                note: "教化要看名額和錢，不能先答應結果。",
              },
              {
                place: "榜廳",
                detail: "即日答應人人及第。",
                ok: false,
                note: "修學宮不是保證人人及第。",
              },
              {
                place: "關市",
                detail: "把學宮改成只收商稅的關市。",
                ok: false,
                note: "這次要辦的是學額和經費，不是改做關市。",
              },
            ],
          },
        ],
      },
    ],
  },
  {
    id: "m_min",
    minIdentity: 5,
    rankName: "重臣",
    summary: "限時朝議：邊防和歲費要同時說，新政不能寫成有利無弊。",
    frames: {
      male: {
        title: "面聖陳奏",
        lead: "你在殿上只有一刻。兩道都要揀兼顧兩邊的一句，時辰過了可以再議。",
      },
      female: {
        title: "鳳冠與議",
        lead: "你以重臣的身份在朝上補一句。兩道都要兼顧兩邊，時辰過了可以再議。",
      },
    },
    steps: [
      {
        engine: "verdict",
        seconds: 45,
        how: "朝會有時限。揀一句同時顧到兩邊的話。時辰過了可以再議，不會鎖死。兩道都揀中，這個任務才算完成。",
        rounds: [
          {
            prompt: "陛下問：邊患和歲費不能同時不管。你陳哪一句？",
            femalePrompt: "朝上有人只報邊功。你以重臣的身份補哪一句？",
            options: [
              {
                text: "邊防要守，歲費和民力要同時寫上。",
                femaleText: "邊功之外，歲費和民力要同時寫上。",
                ok: true,
                note: "兩邊都顧到，這一刻可以陳。",
              },
              {
                text: "只報連戰連勝，不提糧餉。",
                ok: false,
                note: "不提糧餉，就只顧了一邊。",
              },
              {
                text: "建議即日廢除所有邊郡。",
                ok: false,
                note: "不管邊患，不是兼顧。",
              },
            ],
          },
          {
            prompt: "有人請把一項新政寫成有利無弊。你怎樣表態？",
            femalePrompt: "有人請你在朝上把新政寫成有利無弊。你怎樣表態？",
            options: [
              {
                text: "成效和代價並陳，再請裁決。",
                ok: true,
                note: "沒有寫成有利無弊。可以這樣表態。",
              },
              {
                text: "寫成百利而無一弊。",
                ok: false,
                note: "有利無弊，就是把代價藏起。",
              },
              {
                text: "把前朝年號套到本朝，糊混過去。",
                ok: false,
                note: "年號套錯，不能代替判斷。",
              },
            ],
          },
        ],
      },
    ],
  },
  {
    id: "m_lord",
    minIdentity: 6,
    rankName: "諸侯",
    summary: "執旗之前先把亂因講穩，不能收成一人或一個天命。",
    frames: {
      male: {
        title: "執旗之前",
        lead: "城下有人催你表態。先把這幾段因果講穩，再決定守城或勤王。",
      },
      female: {
        title: "臨城問因",
        lead: "城下有人催你表態。鳳氅臨城，仍要先把因果講穩，不能收成一句天命。",
      },
    },
    steps: [
      {
        engine: "cause",
        how: "先看結果，再揀講得較穩的原因。把後果收成一件事，就要重揀。三段都揀中，這個任務才算完成。",
        rounds: [
          {
            result: "安史之亂起，兩京先後受衝擊。",
            prompt: "哪一個原因講得較穩？",
            femalePrompt: "臨城有人只歸咎一人。哪一個原因講得較穩？",
            options: [
              {
                text: "邊鎮兵強、中央調度失衡，安祿山又手握重兵，是多個條件疊在一起。",
                ok: true,
                note: "一場大亂很少只有一個原因。",
              },
              {
                text: "只因楊貴妃一人。",
                ok: false,
                note: "把一場亂收成一人，講得太窄。",
              },
              {
                text: "因為明朝遷都。",
                ok: false,
                note: "朝代錯了。安史之亂在唐代。",
              },
            ],
          },
          {
            result: "亂後藩鎮仍長期存在。",
            prompt: "哪一句講得較穩？",
            options: [
              {
                text: "戰亂打斷中央對地方軍隊的控制，善後未能一次收回。",
                ok: true,
                note: "亂平不等於當日所有藩鎮消失。",
              },
              {
                text: "亂平的同一日，藩鎮全部消失。",
                ok: false,
                note: "史實不是當日全部消失。",
              },
              {
                text: "這是秦代的郡縣，與唐代無關。",
                ok: false,
                note: "藩鎮是唐代的局面，不是秦代郡縣。",
              },
            ],
          },
          {
            result: "城下有人請你藉亂自立，並說史書自然會寫成順天應人。",
            prompt: "執旗之前，你怎樣講這句？",
            femalePrompt: "鳳氅臨城，你怎樣講這句？",
            options: [
              {
                text: "先把亂因講清楚。守城或勤王是決定，自立不會因此就正當。",
                ok: true,
                note: "有亂不是自立的證明。因果要先講穩。",
              },
              {
                text: "既然有亂，自立就等於天命。",
                ok: false,
                note: "亂事本身不是天命的證據。",
              },
              {
                text: "把安史之亂改寫成漢武帝通西域。",
                ok: false,
                note: "通西域是另一件事，不能改寫這場亂。",
              },
            ],
          },
        ],
      },
    ],
  },
  {
    id: "m_sov",
    minIdentity: 7,
    rankName: "帝王",
    rankAlt: "女帝",
    summary: "先對質詔稿有沒有寫得太盡，再限時批第一道。",
    frames: {
      male: {
        title: "登基第一道",
        lead: "冕旒之下，第一道仍要先核對兩份詔稿，再在時限內批一句兼顧邊防和民生的話。",
      },
      female: {
        title: "女帝第一道",
        lead: "鳳袍之下，第一道仍要先核對兩份詔稿，再在時限內批一句兼顧邊防和民生的話。",
      },
    },
    steps: [
      {
        engine: "confront",
        how: "兩份詔稿並排。判斷下面那句有沒有超出材料。兩則都判斷對，才到下一段。",
        rounds: [
          {
            left: { tag: "詔稿甲", text: "邊郡仍要戍守。" },
            right: { tag: "詔稿乙", text: "地方報有災，倉廩還要核。" },
            claim: "因此天下已無一處邊患，亦無一戶受災。",
            femaleClaim: "因此女帝登基當日，天下已無一處邊患，亦無一戶受災。",
            options: [
              {
                text: "兩則都只講要辦的事，不能收成天下已經無事。",
                ok: true,
                note: "要辦邊防和核倉，不等於天下已經無事。",
              },
              {
                text: "詔書寫了，就等於全國統計。",
                ok: false,
                note: "草稿不是戶口統計。",
              },
              {
                text: "必須改成天下皆反，才算小心。",
                ok: false,
                note: "對質不是改成相反的絕對句。",
              },
            ],
          },
          {
            left: { tag: "詔稿甲", text: "史官擬寫：登基當日，百官皆賀。" },
            right: { tag: "詔稿乙", text: "同日仍有未決的糧餉和邊報。" },
            claim: "所以萬世無異議，制度一日完成。",
            options: [
              {
                text: "賀表不是人人統計，未決的事要留下。",
                ok: true,
                note: "百官皆賀，不能收成萬世無異議。",
              },
              {
                text: "百官皆賀，就等於萬世無異議。",
                ok: false,
                note: "當日的賀表，不是萬世的統計。",
              },
              {
                text: "把未決的邊報塗掉，詔書就穩妥。",
                ok: false,
                note: "塗掉未決，不是對質。",
              },
            ],
          },
        ],
      },
      {
        engine: "verdict",
        seconds: 45,
        how: "時限內批第一道。要同時寫到邊防和民生。時辰過了可以再議。",
        rounds: [
          {
            prompt: "冕旒之下，第一道仍要同時寫邊防和民生。你批哪一句？",
            femalePrompt: "鳳袍之下，第一道仍要同時寫邊防和民生。你批哪一句？",
            options: [
              {
                text: "帝王第一道：邊郡照舊戍守，災區先核倉再賑，兩件分開寫。",
                femaleText: "女帝第一道：邊郡照舊戍守，災區先核倉再賑，兩件分開寫。",
                ok: true,
                note: "邊防和民生都在，而且沒有併成已經完成。",
              },
              {
                text: "只寫祥瑞，不提邊防和賑災。",
                ok: false,
                note: "祥瑞代替不了邊防和民生。",
              },
              {
                text: "把明年的事寫成今日已全部完成。",
                ok: false,
                note: "未辦的事不能寫成今日已完成。",
              },
            ],
          },
        ],
      },
    ],
  },
];

const KIND = {
  dialogue: "對話",
  ledger: "批牘",
  route: "擇路",
  verdict: "朝議",
  cause: "因果",
  confront: "對質",
};

export const IDENTITY_MISSION_IDS = IDENTITY_MISSIONS.map((m) => m.id);

export function missionKindLabel(mission) {
  const names = [];
  for (const step of mission?.steps || []) {
    const label = KIND[step.engine] || "任務";
    if (!names.includes(label)) names.push(label);
  }
  return names.join("、") || "任務";
}

export function visibleMissions(identityId) {
  const id = Math.max(0, Number(identityId) || 0);
  return IDENTITY_MISSIONS.filter((m) => id >= m.minIdentity);
}

function genderOf(gender) {
  return gender === "female" ? "female" : "male";
}

function lineText(node, gender, baseKey, femaleKey) {
  if (gender === "female" && node && node[femaleKey]) return node[femaleKey];
  return node ? node[baseKey] : "";
}

export function frameMission(mission, gender) {
  const g = genderOf(gender);
  const frame = mission.frames[g] || mission.frames.male;
  const steps = mission.steps.map((step) => {
    if (step.engine === "dialogue") {
      return {
        engine: "dialogue",
        how: step.how,
        speaker: frame.speaker || "同門",
        lines: (step.lines || []).map((line) => ({
          prompt: lineText(line, g, "prompt", "femalePrompt"),
          choices: (line.choices || []).map((choice) => ({
            text: lineText(choice, g, "text", "femaleText"),
            good: !!choice.good,
            reply: choice.reply || "",
          })),
        })),
      };
    }
    return {
      engine: step.engine,
      how: step.how,
      seconds: step.seconds,
      rounds: (step.rounds || []).map((round) => ({
        left: round.left,
        right: round.right,
        from: round.from,
        situation: lineText(round, g, "situation", "femaleSituation"),
        prompt: lineText(round, g, "prompt", "femalePrompt"),
        mission: lineText(round, g, "mission", "femaleMission"),
        result: lineText(round, g, "result", "femaleResult"),
        claim: lineText(round, g, "claim", "femaleClaim"),
        options: (round.options || []).map((opt) => ({
          text: lineText(opt, g, "text", "femaleText"),
          place: lineText(opt, g, "place", "femalePlace"),
          detail: opt.detail || "",
          effect: opt.effect || "",
          cost: opt.cost || "",
          ok: !!opt.ok,
          note: opt.note || "",
        })),
      })),
    };
  });
  return {
    id: mission.id,
    minIdentity: mission.minIdentity,
    rankName: g === "female" && mission.rankAlt ? mission.rankAlt : mission.rankName,
    title: frame.title,
    lead: frame.lead,
    summary: mission.summary,
    steps,
  };
}

export function packIdentityMissions(raw) {
  const out = {};
  if (!raw || typeof raw !== "object") return out;
  for (const id of IDENTITY_MISSION_IDS) {
    const row = raw[id];
    if (!row || typeof row !== "object") continue;
    out[id] = {
      done: row.done ? 1 : 0,
      rewarded: row.rewarded ? 1 : 0,
      step: Math.max(0, Math.min(6, Number(row.step) || 0)),
      at: Number(row.at) || 0,
    };
  }
  return out;
}
