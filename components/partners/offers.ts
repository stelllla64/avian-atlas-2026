import type { Locale, Species } from '@/lib/data/schema';

export type Scene = 'school' | 'venue';
export type Exhibit = Pick<Species, 'id' | 'names' | 'months' | 'illustration' | 'audio'>;
export type Plan = {
  name: string;
  title: string;
  desc: string;
  lead: string;
  theme: string;
  head: string;
  description: string;
  steps: [string, string][];
  payor: string;
  measure: string;
  follow: string;
  durations: string[];
  conditions: string[];
  activities: string[];
  purpose: string;
  host: string;
  test: string;
};

// 试点建议，非业绩或客户记录。服务端只传入当前语言的文案。
export const offers: Record<Locale, Record<Scene, Plan>> = {
  zh: {
    school: {
      name: '学校研学',
      theme: '从鸟鸣到月历',
      title: '把一声鸟鸣，带进课堂。',
      desc: '先听三秒云雀，再读十二个月的观测记录。\n让学生用一张图，说清自己发现了什么。',
      lead: '课堂片段　/　读图练习',

      head: '一堂课，三份交付。',
      description: '从老师备课，到学生读图，再到课后复盘。用一节课验证是否值得继续。',
      steps: [
        ['教师备课包', '云雀水彩图、带署名的原声入口、月份对照和提问单。没有音响时，从图鉴开始。'],
        ['投屏课程', '老师控制播放。学生跟随图鉴、月历和地图，找出两个有差异的月份。'],
        ['课后复盘表', '只记录班级整体完成情况，汇总误读原因与备课耗时，交给老师复用。'],
      ],
      payor: '中小学科学教研组、研学机构',
      measure: '课程准备费＋按班次计的授课服务',
      durations: ['20 分钟', '40 分钟', '45 分钟'],
      conditions: ['教室投屏 · 可播放声音', '教室投屏 · 无声读图', '无网络 · 本地资料与纸质备用'],
      activities: ['播放三秒云雀原声，观察图版。', '从水彩图开始，静音读图。', '分发纸质图表，分组对照。'],
      purpose: '学生能用云雀的两个观测月份，区分记录数量与种群数量。',
      host: '科学教师组织分组、准备投屏并匿名汇总答题情况。羽迹方准备教学资料、协助试教和复盘。',
      test: '建议以全班参与人数为分母，至少 80% 的学生能选对「记录条数差异」，并写出一个可能影响记录量的因素。',
      follow: '复盘备课时间、学生最常见的误读，再决定是否按学期补充本地鸟种。',
    },
    venue: {
      name: '场馆展陈',
      theme: '羽迹 · 全球鸟类分布图鉴',
      title: '把《羽迹》带进展馆。',
      desc: '丹顶鹤在哪里繁殖，又飞往哪里越冬？\n跟着它的身影，在世界地图上寻找答案。',
      lead: '展馆投屏　/　全球鸟类分布图鉴',
      head: '一个展位，三项服务。',
      description: '沿用《羽迹》的首页、地图和物种详情。馆方可用同一套图鉴做现场讲解，也可让观众自由探索。',
      steps: [
        ['讲解路线', '以丹顶鹤为例，从首页进入图鉴地图，查看分布和栖息地，再到濒危名录了解保护等级。'],
        ['大屏适配', '按展厅的屏幕比例和观看距离校准显示大小，检查导航、搜索和地图缩放是否方便操作。'],
        ['现场联调', '在展馆设备上走完导览路线，核对离线内容，交付讲解词、开关机指引和日常巡检表。'],
      ],
      payor: '自然博物馆、湿地公园科普部门',
      measure: '讲解策划费＋按展位计的适配服务',
      durations: ['3 天', '7 天', '14 天'],
      conditions: ['横屏触控 · 观众自主浏览', '大屏投影 · 讲解员操作', '无网络 · 本地图鉴'],
      activities: [
        '观众触摸首页的「打开图鉴地图」，搜索丹顶鹤，点开物种详情。',
        '讲解员投屏展示首页，在图鉴地图中搜索丹顶鹤，结合物种详情介绍栖息地。',
        '从本机启动离线版，在图鉴地图中查找丹顶鹤，打开本地物种详情。',
      ],
      purpose: '观众能在《羽迹》中找到丹顶鹤的分布，并说出一种典型栖息地。',
      host: '馆方提供展位、设备与讲解人员。羽迹方核对素材，协助设置显示比例、测试导览路线并汇总反馈。',
      test: '匿名观察前 10 次体验，建议至少 8 次能在 2 分钟内找到丹顶鹤的分布并打开详情。检查投影画面是否完整、后排文字是否可读。',
      follow: '根据找鸟用时、操作难点和现场可读性，决定是否扩展到其他展厅。',
    },
  },
  en: {
    school: {
      name: 'Schools',
      theme: 'A year in birdsong',
      title: 'Birdsong in the classroom',
      desc: 'Listen to a skylark for three seconds.\nCan one chart tell us how many birds there are?',
      lead: 'Classroom  /  Reading a chart',
      head: 'One lesson, three resources',
      description: 'Try a lesson, from planning to review, before committing to a full term.',
      steps: [
        [
          'Teacher pack',
          'A watercolour plate, a credited recording, a monthly chart and prompts. Start with the plate if speakers are unavailable.',
        ],
        [
          'Guided lesson',
          'The teacher controls playback. Pupils explore the field guide, calendar and map to find two months with different record counts.',
        ],
        [
          'Review sheet',
          'Keep only class totals, common mistakes and preparation time. Leave a reusable copy with the teacher.',
        ],
      ],
      payor: 'School science departments and outdoor educators',
      measure: 'Lesson preparation plus teaching per class',
      follow: 'Review preparation time and common mistakes before adding local birds each term.',
      durations: ['20 min', '40 min', '45 min'],
      conditions: ['Projector with speakers', 'Projector without sound', 'Offline charts and printouts'],
      activities: [
        'Play three seconds of skylark song and study the plate.',
        'Study the plate without sound.',
        'Hand out the charts for group discussion.',
      ],
      purpose: 'Pupils distinguish skylark records from population size.',
      host: 'Teachers arrange groups and gather anonymous totals. AvianAtlas supplies materials and helps run and review the lesson.',
      test: 'Aim for 80% of participants to pick “Record counts” and name one factor that affects the number of records.',
    },
    venue: {
      name: 'Exhibitions',
      theme: 'AvianAtlas on display',
      title: 'Bring the atlas into the gallery',
      desc: 'Where do red-crowned cranes breed and spend the winter?\nFollow them across the world map.',
      lead: 'In the gallery  /  AvianAtlas',
      head: 'One station, three services',
      description:
        'The original homepage, atlas and bird profiles serve both guided tours and independent visits.',
      steps: [
        [
          'Tour script',
          'Find the red-crowned crane on the map, explore its habitat and check its conservation status on the Red List.',
        ],
        [
          'Display setup',
          'Adjust scale for the screen and viewing distance. Check navigation, search and map controls.',
        ],
        [
          'On-site checks',
          'Walk through the tour and check offline content. Hand over a script, start-up guide and maintenance checklist.',
        ],
      ],
      payor: 'Natural history museums and wetland education teams',
      measure: 'Tour planning plus setup per station',
      follow: 'Review search times, navigation difficulties and legibility before adding more galleries.',
      durations: ['3 days', '7 days', '14 days'],
      conditions: ['Self-guided touchscreen', 'Staff-led projection', 'Offline atlas'],
      activities: [
        'Visitors open the atlas from the homepage, find the red-crowned crane and open its profile.',
        'A guide projects the homepage, searches for the crane on the map and describes its habitat using the profile.',
        'Start the local edition, find the crane in the offline atlas and open its profile.',
      ],
      purpose: 'Visitors find the range of the red-crowned crane and name one typical habitat.',
      host: 'The venue provides the space, equipment and staff. AvianAtlas checks materials, adjusts display scale, tests the tour and reviews feedback.',
      test: 'Observe ten visits anonymously. Aim for at least eight visitors to find the range and profile within two minutes. Check readability from the back of the room.',
    },
  },
};
