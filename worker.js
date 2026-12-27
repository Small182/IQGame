import {reservePack,bankStatus,initBank} from "./bank.js";
import {importWikidata,wikiStatus} from "./wikidata.js";
import {GameRoom} from "./room.js";
import {generateDrafts,reviewDrafts,aiStatus,initAI} from "./ai.js";
export {GameRoom};
// Immutable initial bank from migrations/0001_initial.sql. Only used if the table is absent.
const initialStatements=[
  "CREATE TABLE IF NOT EXISTS questions (\n id TEXT PRIMARY KEY, category TEXT NOT NULL, position INTEGER NOT NULL,\n difficulty INTEGER NOT NULL CHECK(difficulty BETWEEN 0 AND 2),\n question TEXT NOT NULL, answers TEXT NOT NULL,\n is_final INTEGER NOT NULL CHECK(is_final IN (0,1)),\n active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1))\n)",
  "CREATE INDEX IF NOT EXISTS idx_questions_active ON questions(active,is_final,category,position)",
  "INSERT OR IGNORE INTO questions (id,category,position,difficulty,question,answers,is_final) VALUES ('q-0-0','Географія',0,0,'Столиця Франції?','Париж',0),\n('q-0-1','Географія',1,0,'Найбільший океан?','Тихий океан|Тихий',0),\n('q-0-2','Географія',2,0,'На якому материку Єгипет має більшу частину території?','Африка|Африці',0),\n('q-0-3','Географія',3,0,'Яка річка протікає через Лондон?','Темза',0),\n('q-0-4','Географія',4,0,'Столиця Італії?','Рим',0),\n('q-0-5','Географія',5,1,'Столиця Канади?','Оттава',0),\n('q-0-6','Географія',6,1,'Яке море омиває Одесу?','Чорне море|Чорне',0),\n('q-0-7','Географія',7,1,'Яка країна має столицю Лісабон?','Португалія',0),\n('q-0-8','Географія',8,1,'Найбільший острів світу, якщо не враховувати материки?','Гренландія',0),\n('q-0-9','Географія',9,1,'У якій країні місто Краків?','Польща|Польщі',0),\n('q-0-10','Географія',10,2,'Столиця Монголії?','Улан-Батор|Улан Батор',0),\n('q-0-11','Географія',11,2,'Яка протока відділяє Іспанію від Марокко?','Гібралтарська протока|Гібралтар',0),\n('q-0-12','Географія',12,2,'Яка столиця Бутану?','Тхімпху|Тімпху',0),\n('q-0-13','Географія',13,2,'Яка річка протікає через Багдад?','Тигр',0),\n('q-0-14','Географія',14,2,'Яке озеро є найглибшим у світі?','Байкал',0)",
  "INSERT OR IGNORE INTO questions (id,category,position,difficulty,question,answers,is_final) VALUES ('q-1-0','Історія',0,0,'Хто був першим президентом США?','Джордж Вашингтон|Вашингтон',0),\n('q-1-1','Історія',1,0,'У якій країні збудовані піраміди Гізи?','Єгипет|Єгипті',0),\n('q-1-2','Історія',2,0,'У якому місті стояв Колізей?','Рим|Римі',0),\n('q-1-3','Історія',3,0,'Який мореплавець досяг Карибських островів у 1492 році?','Христофор Колумб|Колумб',0),\n('q-1-4','Історія',4,0,'Який рік завершення Другої світової війни?','1945',0),\n('q-1-5','Історія',5,1,'У якому році впала Берлінська стіна?','1989',0),\n('q-1-6','Історія',6,1,'Який французький імператор зазнав поразки під Ватерлоо?','Наполеон|Наполеон Бонапарт',0),\n('q-1-7','Історія',7,1,'Який народ створив місто Мачу-Пікчу?','Інки|Інка',0),\n('q-1-8','Історія',8,1,'Яке місто було столицею Візантійської імперії?','Константинополь',0),\n('q-1-9','Історія',9,1,'Яку країну об''єднав Отто фон Бісмарк?','Німеччина|Німеччину',0),\n('q-1-10','Історія',10,2,'У якому році відбулася битва при Гастінгсі?','1066',0),\n('q-1-11','Історія',11,2,'Який мир 1648 року завершив Тридцятилітню війну?','Вестфальський мир|Вестфальський',0),\n('q-1-12','Історія',12,2,'Хто був першим імператором Риму?','Октавіан Август|Август|Октавіан',0),\n('q-1-13','Історія',13,2,'Яка династія правила Китаєм безпосередньо перед Цін?','Мін',0),\n('q-1-14','Історія',14,2,'У якому році підписано Велику хартію вольностей?','1215',0)",
  "INSERT OR IGNORE INTO questions (id,category,position,difficulty,question,answers,is_final) VALUES ('q-2-0','Наука',0,0,'Хімічний символ кисню?','O|О',0),\n('q-2-1','Наука',1,0,'Яка сила притягує предмети до Землі?','Гравітація|Сила тяжіння',0),\n('q-2-2','Наука',2,0,'Скільки градусів має прямий кут?','90|дев''яносто',0),\n('q-2-3','Наука',3,0,'Яка речовина має формулу H2O?','Вода',0),\n('q-2-4','Наука',4,0,'Який орган перекачує кров?','Серце',0),\n('q-2-5','Наука',5,1,'Яка одиниця сили в СІ?','Ньютон',0),\n('q-2-6','Наука',6,1,'Яка частинка має негативний електричний заряд?','Електрон',0),\n('q-2-7','Наука',7,1,'Який газ становить найбільшу частку атмосфери Землі?','Азот',0),\n('q-2-8','Наука',8,1,'Який метал має символ Fe?','Залізо',0),\n('q-2-9','Наука',9,1,'Який вчений сформулював загальну теорію відносності?','Альберт Ейнштейн|Ейнштейн|Айнштайн',0),\n('q-2-10','Наука',10,2,'Яка одиниця електричної ємності?','Фарад',0),\n('q-2-11','Наука',11,2,'Як називається перехід твердого тіла безпосередньо в газ?','Сублімація|Сублімацією',0),\n('q-2-12','Наука',12,2,'Який елемент має атомний номер 74?','Вольфрам',0),\n('q-2-13','Наука',13,2,'Яка стала пов''язує енергію фотона з частотою?','Стала Планка|Планка',0),\n('q-2-14','Наука',14,2,'Яка органела клітини синтезує більшість білків?','Рибосома|Рибосоми',0)",
  "INSERT OR IGNORE INTO questions (id,category,position,difficulty,question,answers,is_final) VALUES ('q-3-0','Україна',0,0,'Столиця України?','Київ',0),\n('q-3-1','Україна',1,0,'Яка річка протікає через Київ?','Дніпро',0),\n('q-3-2','Україна',2,0,'Хто написав «Кобзар»?','Тарас Шевченко|Шевченко|Тарас Григорович Шевченко',0),\n('q-3-3','Україна',3,0,'Коли святкують День Незалежності України?','24 серпня|двадцять четвертого серпня',0),\n('q-3-4','Україна',4,0,'Найвища гора України?','Говерла',0),\n('q-3-5','Україна',5,1,'Хто написав музику до державного гімну України?','Михайло Вербицький|Вербицький',0),\n('q-3-6','Україна',6,1,'У якому році проголошено незалежність України?','1991',0),\n('q-3-7','Україна',7,1,'Яке місто називають містом Лева?','Львів',0),\n('q-3-8','Україна',8,1,'Хто авторка «Лісової пісні»?','Леся Українка|Лариса Косач',0),\n('q-3-9','Україна',9,1,'Який південний український порт відомий Потьомкінськими сходами?','Одеса',0),\n('q-3-10','Україна',10,2,'Хто створив оперу «Запорожець за Дунаєм»?','Семен Гулак-Артемовський|Гулак-Артемовський',0),\n('q-3-11','Україна',11,2,'Який гетьман уклав конституцію 1710 року?','Пилип Орлик|Орлик',0),\n('q-3-12','Україна',12,2,'У якому році засновано Українську академію наук?','1918',0),\n('q-3-13','Україна',13,2,'Хто автор роману «Місто»?','Валер''ян Підмогильний|Підмогильний',0),\n('q-3-14','Україна',14,2,'Як називається найвища вершина Кримських гір?','Роман-Кош|Роман Кош',0)",
  "INSERT OR IGNORE INTO questions (id,category,position,difficulty,question,answers,is_final) VALUES ('q-4-0','Природа',0,0,'Найбільша наземна тварина?','Африканський слон|Слон',0),\n('q-4-1','Природа',1,0,'Яка тварина має довгу шию та плямисту шерсть?','Жирафа|Жираф',0),\n('q-4-2','Природа',2,0,'Що виробляють медоносні бджоли?','Мед',0),\n('q-4-3','Природа',3,0,'Яка тварина є символом Австралії та пересувається стрибками?','Кенгуру',0),\n('q-4-4','Природа',4,0,'Яка пташка відома здатністю імітувати людську мову?','Папуга',0),\n('q-4-5','Природа',5,1,'Найбільша тварина на Землі?','Синій кит|Блакитний кит',0),\n('q-4-6','Природа',6,1,'Який ссавець відкладає яйця і має качиний дзьоб?','Качкодзьоб',0),\n('q-4-7','Природа',7,1,'Який пігмент надає листю зеленого кольору?','Хлорофіл',0),\n('q-4-8','Природа',8,1,'Як називається перетворення гусені на метелика?','Метаморфоз|Метаморфоза',0),\n('q-4-9','Природа',9,1,'Які дерева мають жолуді?','Дуби|Дуб',0),\n('q-4-10','Природа',10,2,'Який рід дерев охоплює гігантську секвою?','Секвоядендрон|Sequoiadendron',0),\n('q-4-11','Природа',11,2,'Яка наука вивчає гриби?','Мікологія',0),\n('q-4-12','Природа',12,2,'Яка найбільша сучасна ящірка?','Комодський варан|Варан Комодо',0),\n('q-4-13','Природа',13,2,'Як називають тварин, активних переважно у сутінках?','Сутінкові|Сутінкові тварини',0),\n('q-4-14','Природа',14,2,'Який птах є найбільшим за розмахом крил серед сучасних птахів?','Мандрівний альбатрос|Альбатрос мандрівний',0)",
  "INSERT OR IGNORE INTO questions (id,category,position,difficulty,question,answers,is_final) VALUES ('q-5-0','Кіно',0,0,'Як звати хлопчика-чарівника з Гоґвортсу зі шрамом на лобі?','Гаррі Поттер|Поттер',0),\n('q-5-1','Кіно',1,0,'Який мультфільм розповідає про лева Сімбу?','Король Лев',0),\n('q-5-2','Кіно',2,0,'Як звати дерев''яного хлопчика, у якого росте ніс?','Піноккіо',0),\n('q-5-3','Кіно',3,0,'Яке ім''я має зелений огр з однойменного мультфільму?','Шрек',0),\n('q-5-4','Кіно',4,0,'Який фільм Джеймса Кемерона 1997 року присвячений відомому лайнеру?','Титанік',0),\n('q-5-5','Кіно',5,1,'Хто режисер фільму «Щелепи»?','Стівен Спілберг|Спілберг',0),\n('q-5-6','Кіно',6,1,'Як звати археолога з кінофраншизи про пошуки стародавніх артефактів, якого грає Гаррісон Форд?','Індіана Джонс',0),\n('q-5-7','Кіно',7,1,'Хто зіграв Форреста Гампа?','Том Генкс|Том Хенкс',0),\n('q-5-8','Кіно',8,1,'Яка країна створила фільм «Паразити» 2019 року?','Південна Корея|Республіка Корея',0),\n('q-5-9','Кіно',9,1,'Хто режисер «Володаря перснів» 2001–2003 років?','Пітер Джексон|Джексон',0),\n('q-5-10','Кіно',10,2,'Хто режисер фільму «Сім самураїв»?','Акіра Куросава|Куросава',0),\n('q-5-11','Кіно',11,2,'Хто зіграв головну роль у фільмі «Амелі»?','Одрі Тоту|Одре Тоту',0),\n('q-5-12','Кіно',12,2,'Який режисер створив «Космічну одіссею 2001 року»?','Стенлі Кубрик|Кубрик',0),\n('q-5-13','Кіно',13,2,'Хто режисер «Тіней забутих предків»?','Сергій Параджанов|Параджанов',0),\n('q-5-14','Кіно',14,2,'Який фільм 1927 року Фріца Ланга зображує футуристичне місто?','Метрополіс',0)",
  "INSERT OR IGNORE INTO questions (id,category,position,difficulty,question,answers,is_final) VALUES ('q-6-0','Література',0,0,'Хто написав «Ромео і Джульєтту»?','Вільям Шекспір|Шекспір',0),\n('q-6-1','Література',1,0,'Як звати друга Шерлока Голмса, лікаря?','Доктор Ватсон|Ватсон|Джон Ватсон',0),\n('q-6-2','Література',2,0,'Хто написав «Маленького принца»?','Антуан де Сент-Екзюпері|Сент-Екзюпері|Екзюпері',0),\n('q-6-3','Література',3,0,'Який персонаж живе на острові після корабельної аварії у романі Даніеля Дефо?','Робінзон Крузо|Робінзон',0),\n('q-6-4','Література',4,0,'Хто написав «Алісу в Країні див»?','Льюїс Керролл|Льюїс Керрол|Керролл|Керрол',0),\n('q-6-5','Література',5,1,'Хто автор «Дон Кіхота»?','Мігель де Сервантес|Сервантес',0),\n('q-6-6','Література',6,1,'Хто написав роман «1984»?','Джордж Орвелл|Орвелл|Оруелл',0),\n('q-6-7','Література',7,1,'Хто автор «Кайдашевої сім''ї»?','Іван Нечуй-Левицький|Нечуй-Левицький',0),\n('q-6-8','Література',8,1,'Хто створив Еркюля Пуаро?','Агата Крісті|Крісті',0),\n('q-6-9','Література',9,1,'Хто написав «Гобіта»?','Джон Толкін|Толкін|Джон Рональд Руел Толкін',0),\n('q-6-10','Література',10,2,'Хто автор «Імені троянди»?','Умберто Еко|Еко',0),\n('q-6-11','Література',11,2,'Хто написав «Сто років самотності»?','Габріель Гарсія Маркес|Гарсія Маркес|Маркес',0),\n('q-6-12','Література',12,2,'Хто автор поеми «Божественна комедія»?','Данте Аліг''єрі|Данте',0),\n('q-6-13','Література',13,2,'Хто написав «Процес»?','Франц Кафка|Кафка',0),\n('q-6-14','Література',14,2,'Хто автор «Улісса» 1922 року?','Джеймс Джойс|Джойс',0)",
  "INSERT OR IGNORE INTO questions (id,category,position,difficulty,question,answers,is_final) VALUES ('q-7-0','Музика',0,0,'Скільки струн має звичайна класична гітара?','6|шість',0),\n('q-7-1','Музика',1,0,'Який інструмент має чорні та білі клавіші й струни, по яких ударяють молоточки?','Фортепіано|Піаніно|Рояль',0),\n('q-7-2','Музика',2,0,'У якому гурті співав Фредді Мерк''юрі?','Queen|Квін',0),\n('q-7-3','Музика',3,0,'Яка співачка відома піснею «Rolling in the Deep»?','Адель|Adele',0),\n('q-7-4','Музика',4,0,'Як називається колектив співаків, що співає разом?','Хор',0),\n('q-7-5','Музика',5,1,'Хто написав балет «Лебедине озеро»?','Петро Чайковський|Чайковський',0),\n('q-7-6','Музика',6,1,'Хто написав «Чотири пори року»?','Антоніо Вівальді|Вівальді',0),\n('q-7-7','Музика',7,1,'Хто написав музику «Щедрика» в хоровій обробці?','Микола Леонтович|Леонтович',0),\n('q-7-8','Музика',8,1,'Як називається найнижчий чоловічий співочий голос?','Бас',0),\n('q-7-9','Музика',9,1,'Яка країна є батьківщиною гурту ABBA?','Швеція',0),\n('q-7-10','Музика',10,2,'Хто написав оперу «Кармен»?','Жорж Бізе|Бізе',0),\n('q-7-11','Музика',11,2,'Який композитор написав «Болеро» 1928 року?','Моріс Равель|Равель',0),\n('q-7-12','Музика',12,2,'Який композитор створив «Добре темперований клавір»?','Йоганн Себастьян Бах|Бах',0),\n('q-7-13','Музика',13,2,'Який музичний термін означає поступове посилення гучності?','Крещендо|Кресчендо|Crescendo',0),\n('q-7-14','Музика',14,2,'Хто написав оперу «Чарівна флейта»?','Вольфганг Амадей Моцарт|Моцарт',0)",
  "INSERT OR IGNORE INTO questions (id,category,position,difficulty,question,answers,is_final) VALUES ('q-8-0','Спорт',0,0,'Скільки гравців однієї команди одночасно на полі на початку футбольного матчу?','11|одинадцять',0),\n('q-8-1','Спорт',1,0,'У якому спорті використовують ракетку та волан?','Бадмінтон',0),\n('q-8-2','Спорт',2,0,'Скільки кілець на олімпійському прапорі?','5|п''ять',0),\n('q-8-3','Спорт',3,0,'Як називається вид спорту з киданням м''яча у кошик?','Баскетбол',0),\n('q-8-4','Спорт',4,0,'Який вид спорту пов''язаний із шайбою?','Хокей',0),\n('q-8-5','Спорт',5,1,'Яка довжина марафону в кілометрах?','42,195|42.195|42 км 195 м|42 кілометри 195 метрів',0),\n('q-8-6','Спорт',6,1,'Скільки гравців однієї волейбольної команди одночасно на майданчику?','6|шість',0),\n('q-8-7','Спорт',7,1,'Який вид спорту включає плавання, велогонку та біг?','Тріатлон',0),\n('q-8-8','Спорт',8,1,'Як називається шахова ситуація, коли королю загрожують і він не може врятуватися?','Мат',0),\n('q-8-9','Спорт',9,1,'У якому спорті використовують термін «ейc» для подачі без прийому?','Теніс|Волейбол',0),\n('q-8-10','Спорт',10,2,'У якому році відбулися перші сучасні Олімпійські ігри?','1896',0),\n('q-8-11','Спорт',11,2,'Скільки лунок на стандартному повнорозмірному полі для гольфу?','18|вісімнадцять',0),\n('q-8-12','Спорт',12,2,'Яка країна приймала літні Олімпійські ігри 1964 року?','Японія',0),\n('q-8-13','Спорт',13,2,'Які дві дисципліни поєднує біатлон?','Лижні перегони та стрільба|Лижі і стрільба|Лижний біг і стрільба|Стрільба та лижні перегони',0),\n('q-8-14','Спорт',14,2,'Скільки очок приносить кидок з-за триочкової лінії у баскетболі?','3|три',0)",
  "INSERT OR IGNORE INTO questions (id,category,position,difficulty,question,answers,is_final) VALUES ('q-9-0','Кулінарія',0,0,'Основний інгредієнт картопляного пюре?','Картопля',0),\n('q-9-1','Кулінарія',1,0,'Який фрукт використовують як основний інгредієнт гуакамоле?','Авокадо',0),\n('q-9-2','Кулінарія',2,0,'Яка країна традиційно асоціюється з суші?','Японія',0),\n('q-9-3','Кулінарія',3,0,'З якої крупи готують класичний плов?','Рис',0),\n('q-9-4','Кулінарія',4,0,'Який овоч надає традиційному червоному борщу колір?','Буряк',0),\n('q-9-5','Кулінарія',5,1,'Який сир традиційно використовують у грецькому салаті?','Фета',0),\n('q-9-6','Кулінарія',6,1,'Яка основна бобова культура для хумусу?','Нут',0),\n('q-9-7','Кулінарія',7,1,'Яка спеція надає паельї традиційного жовтого кольору?','Шафран',0),\n('q-9-8','Кулінарія',8,1,'Як називається італійський десерт з маскарпоне та кавою?','Тірамісу',0),\n('q-9-9','Кулінарія',9,1,'Який горіх традиційно використовують у генуезькому песто?','Кедровий горіх|Кедрові горіхи|Пінія|Горіхи пінії',0),\n('q-9-10','Кулінарія',10,2,'Як називається французький соус з молока, масла і борошна?','Бешамель',0),\n('q-9-11','Кулінарія',11,2,'Яка реакція надає смаженій їжі характерного коричневого кольору при взаємодії амінокислот і цукрів?','Реакція Маяра|Реакція Майяра|Маяра|Майяра',0),\n('q-9-12','Кулінарія',12,2,'Як називається японський бульйон на основі комбу та сушеного тунця?','Даші|Дасі',0),\n('q-9-13','Кулінарія',13,2,'Яка основна крупа традиційної італійської поленти?','Кукурудзяна|Кукурудза|Кукурудзяна крупа',0),\n('q-9-14','Кулінарія',14,2,'Який французький термін означає приготування продукту у вакуумному пакеті при контрольованій температурі?','Су-від|Су від|Sous vide',0)",
  "INSERT OR IGNORE INTO questions (id,category,position,difficulty,question,answers,is_final) VALUES ('q-10-0','Мистецтво',0,0,'Хто намалював «Мону Лізу»?','Леонардо да Вінчі|Леонардо',0),\n('q-10-1','Мистецтво',1,0,'Які три кольори традиційно вважають основними у живописі?','Червоний жовтий синій|Червоний синій жовтий|Жовтий синій червоний',0),\n('q-10-2','Мистецтво',2,0,'Яке мистецтво створює об''ємні форми з каменю чи глини?','Скульптура',0),\n('q-10-3','Мистецтво',3,0,'Який вид мистецтва пов''язаний з проєктуванням будівель?','Архітектура',0),\n('q-10-4','Мистецтво',4,0,'У якому місті розташований Лувр?','Париж|Парижі',0),\n('q-10-5','Мистецтво',5,1,'Хто намалював «Зоряну ніч»?','Вінсент ван Гог|Ван Гог',0),\n('q-10-6','Мистецтво',6,1,'Хто створив статую «Давид» у 1501–1504 роках?','Мікеланджело|Мікеланджело Буонарроті',0),\n('q-10-7','Мистецтво',7,1,'Хто автор картини «Крик»?','Едвард Мунк|Мунк',0),\n('q-10-8','Мистецтво',8,1,'Який художник відомий картиною «Герніка»?','Пабло Пікассо|Пікассо',0),\n('q-10-9','Мистецтво',9,1,'У якому місті розташована галерея Уффіці?','Флоренція|Флоренції',0),\n('q-10-10','Мистецтво',10,2,'Хто написав «Дівчину з перловою сережкою»?','Ян Вермер|Вермер',0),\n('q-10-11','Мистецтво',11,2,'Який художник створив «Чорний квадрат»?','Казимир Малевич|Малевич',0),\n('q-10-12','Мистецтво',12,2,'Який архітектор спроєктував храм Саграда Фамілія у його найвідомішій концепції?','Антоніо Гауді|Гауді',0),\n('q-10-13','Мистецтво',13,2,'Хто написав «Нічну варту»?','Рембрандт|Рембрандт ван Рейн',0),\n('q-10-14','Мистецтво',14,2,'Яка техніка малювання використовує фарби на вологій штукатурці?','Фреска|Фресковий живопис',0)",
  "INSERT OR IGNORE INTO questions (id,category,position,difficulty,question,answers,is_final) VALUES ('q-11-0','Космос',0,0,'Яка планета найближча до Сонця?','Меркурій',0),\n('q-11-1','Космос',1,0,'Яку планету називають Червоною?','Марс',0),\n('q-11-2','Космос',2,0,'Природний супутник Землі?','Місяць',0),\n('q-11-3','Космос',3,0,'Найбільша планета Сонячної системи?','Юпітер',0),\n('q-11-4','Космос',4,0,'Як називається наша галактика?','Чумацький Шлях|Молочний Шлях',0),\n('q-11-5','Космос',5,1,'Яка планета має найвиразнішу систему кілець?','Сатурн',0),\n('q-11-6','Космос',6,1,'Хто першим ступив на Місяць?','Ніл Армстронг|Армстронг',0),\n('q-11-7','Космос',7,1,'Яка зоря найближча до Землі?','Сонце',0),\n('q-11-8','Космос',8,1,'Яка планета обертається навколо своєї осі з періодом, довшим за її рік?','Венера',0),\n('q-11-9','Космос',9,1,'Яка карликова планета раніше вважалася дев''ятою планетою?','Плутон',0),\n('q-11-10','Космос',10,2,'Який супутник Сатурна має щільну азотну атмосферу?','Титан',0),\n('q-11-11','Космос',11,2,'Як називається найбільший супутник Сонячної системи?','Ганімед',0),\n('q-11-12','Космос',12,2,'Який космічний телескоп запустили у 1990 році?','Габбл|Хаббл|Hubble',0),\n('q-11-13','Космос',13,2,'Який астероїд першим відкрив Джузеппе Піацці у 1801 році?','Церера',0),\n('q-11-14','Космос',14,2,'Який тип зоряного залишку характеризується надзвичайно сильним магнітним полем?','Магнетар',0)",
  "INSERT OR IGNORE INTO questions (id,category,position,difficulty,question,answers,is_final) VALUES ('f-0','Винаходи',0,1,'Хто запатентував телефон у США в 1876 році?','Александр Грем Белл|Александер Грем Белл|Белл|Бел',1),\n('f-1','Географія',1,1,'Яка річка протікає через Будапешт?','Дунай',1),\n('f-2','Культура',2,1,'Який італійський композитор написав оперу «Аїда»?','Джузеппе Верді|Верді',1),\n('f-3','Наука',3,1,'Який вчений відкрив пеніцилін?','Александр Флемінг|Олександр Флемінг|Флемінг',1),\n('f-4','Україна',4,1,'Яке місто було столицею Галицько-Волинської держави за Данила Романовича після перенесення столиці з Галича?','Холм',1),\n('f-5','Література',5,1,'Який письменник створив Нарнію?','Клайв Стейплз Льюїс|Клайв Льюїс|Льюїс',1),\n('f-6','Природа',6,1,'Яка найбільша за висотою сучасна тварина?','Жирафа|Жираф',1),\n('f-7','Історія',7,1,'У якому році людина вперше ступила на Місяць?','1969',1),\n('f-8','Мистецтво',8,1,'Який іспанський художник створив «Постійність пам''яті»?','Сальвадор Далі|Далі',1),\n('f-9','Кулінарія',9,1,'З якої рослини виробляють традиційний японський матча?','Чай|Чайна рослина|Камелія китайська|Camellia sinensis|Зелений чай',1),\n('f-10','Наука',10,1,'Який фізик сформулював закон всесвітнього тяжіння?','Ісаак Ньютон|Ньютон',1),\n('f-11','Космос',11,1,'Яка планета має найбільший середній діаметр після Юпітера?','Сатурн',1),\n('f-12','Музика',12,1,'У якому місті народився Вольфганг Амадей Моцарт?','Зальцбург|Зальцбурзі',1),\n('f-13','Географія',13,1,'Яке місто є столицею Нової Зеландії?','Веллінгтон|Веллінґтон',1),\n('f-14','Історія',14,1,'Як називався корабель, на якому Чарльз Дарвін здійснив відому навколосвітню подорож?','Бігль|Бігл|Beagle',1)"
];
const missingSchema=err=>/no such table:\s*(?:main\.)?questions/i.test(String(err));
let initializing;
async function ensureSchema(db){
 try{await db.prepare("SELECT 1 FROM questions LIMIT 1").first();return;}
 catch(err){if(!missingSchema(err))throw err;}
 if(!initializing){
  initializing=db.batch(initialStatements.map(sql=>db.prepare(sql))).finally(()=>{initializing=undefined;});
 }
 await initializing;
}
const json=(data,status=200,cache="no-store")=>Response.json(data,{status,headers:{"Cache-Control":cache,"X-Content-Type-Options":"nosniff"}});
export default {
 async fetch(request,env){
  const url=new URL(request.url);
  if(!url.pathname.startsWith("/api/")) return env.ASSETS.fetch(request);
  if(url.pathname.startsWith("/api/controllers/"))return routeControllers(request,env,url);
  if(url.pathname.startsWith("/api/buzzer/"))return routeBuzzer(request,env,url);
  if(url.pathname.startsWith("/api/rooms/"))return routeRoom(request,env,url);
  if(url.pathname==="/api/bank/match"){
   if(request.method!=="POST")return json({error:"method_not_allowed"},405);
   if(request.headers.get("Origin")&&request.headers.get("Origin")!==url.origin)return json({error:"origin_not_allowed"},403);
   try{await ensureSchema(env.DB);const text=await request.text();if(text.length>2000)return json({error:"too_large"},413);return json(await reservePack(env,JSON.parse(text)));}
   catch(e){const code=e?.message;if(["bank_not_ready","bank_busy","invalid_profiles","invalid_difficulty"].includes(code))return json({error:code},code.startsWith("invalid")?400:409);console.error("Match bank",String(e));return json({error:"database_unavailable"},503);}
  }
  if(!["/api/health","/api/questions","/api/ai/status","/api/wiki/status","/api/bank/status","/api/bank/jobs"].includes(url.pathname)) return json({error:"not_found"},404);
  if(request.method!=="GET")return json({error:"method_not_allowed"},405);
  if(!env.DB || typeof env.DB.prepare!=="function")return json({error:"database_binding_missing"},503);
  try{
   await ensureSchema(env.DB);
   if(url.pathname==="/api/bank/jobs")return json(await jobStatus(env.DB));
   if(url.pathname==="/api/bank/status")return json({...await bankStatus(env),jobs:await jobStatus(env.DB)});
   if(url.pathname==="/api/ai/status")return json(await aiStatus(env));
   if(url.pathname==="/api/wiki/status")return json(await wikiStatus(env));
   if(url.pathname==="/api/health"){
    await initBank(env.DB);
    const count=await env.DB.prepare("SELECT COUNT(*) AS count FROM questions WHERE active=1").first();
    const stats=await aiStatus(env);
    return json({status:count.count>0?"ok":"empty",version:"0.3.4",questions:count.count+stats.approved,multiplayer:!!env.ROOMS,ai:!!env.AI,wikidata:true},count.count>0?200:503);
   }
   await initAI(env.DB);
   const [base,extra]=await Promise.all([
    env.DB.prepare("SELECT category, difficulty, question, answers, is_final FROM questions WHERE active=1").all(),
    env.DB.prepare("SELECT category, difficulty, question, answers, 0 AS is_final FROM ai_drafts WHERE approved=1 LIMIT 5000").all()
   ]);
   const grouped=new Map(),finals=[];
   for(const row of [...base.results,...extra.results]){
    if(row.is_final){finals.push([row.category,row.question,row.answers]);continue;}
    if(!Number.isInteger(row.difficulty)||row.difficulty<0||row.difficulty>2)continue;
    if(!grouped.has(row.category))grouped.set(row.category,[[],[],[]]);
    grouped.get(row.category)[row.difficulty].push([row.question,row.answers]);
   }
   const sample=arr=>{let a=[...arr];for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a.slice(0,5);};
   const raw=Object.fromEntries([...grouped].filter(([,groups])=>groups.every(g=>g.length>=5)).map(([cat,groups])=>[cat,groups.flatMap(sample)]));
   if(Object.keys(raw).length<10||!finals.length)return json({error:"bank_not_ready"},503);
   return json({version:1,raw,finals},200,"public, max-age=300");
  }catch(err){const message=String(err);console.error("IQGame database unavailable",message);if(/no such table:\s*(?:main\.)?questions/i.test(message))return json({error:"database_schema_missing"},503);return json({error:"database_unavailable"},503);}
 },
 async scheduled(event,env,ctx){ctx.waitUntil(runScheduled(event,env));}

};

async function routeRoom(request,env,url){
 if(!env.ROOMS)return json({error:"rooms_binding_missing"},503);
 const origin=request.headers.get("Origin");if(origin&&origin!==url.origin)return json({error:"origin_not_allowed"},403);
 if(url.pathname==="/api/rooms/create"){
  if(request.method!=="POST")return json({error:"method_not_allowed"},405);
  const code=crypto.randomUUID().replace(/-/g,"").slice(0,8).toUpperCase();
  url.pathname="/api/rooms/"+code+"/create";
  return env.ROOMS.get(env.ROOMS.idFromName(code)).fetch(new Request(url,request));
 }
 const match=url.pathname.match(/^\/api\/rooms\/([A-F0-9]{8})\/(join|socket)$/);
 if(!match)return json({error:"not_found"},404);
 return env.ROOMS.get(env.ROOMS.idFromName(match[1])).fetch(request);
}

async function initJobs(db){
 await db.prepare("CREATE TABLE IF NOT EXISTS bank_jobs(job TEXT PRIMARY KEY,started_at TEXT NOT NULL,finished_at TEXT,status TEXT NOT NULL,added INTEGER NOT NULL DEFAULT 0,detail TEXT NOT NULL DEFAULT '')").run();
}
async function jobStatus(db){
 await initJobs(db);
 return (await db.prepare("SELECT job,started_at,finished_at,status,added,detail FROM bank_jobs ORDER BY job").all()).results;
}
async function runScheduled(event,env){
 const db=env.DB,job=event.cron==="0 * * * *"?"generate":event.cron==="7,37 * * * *"?"review":"wikidata";
 const started=new Date().toISOString();
 await initJobs(db);
 await db.prepare("INSERT INTO bank_jobs(job,started_at,status,added,detail) VALUES(?,?,'running',0,'') ON CONFLICT(job) DO UPDATE SET started_at=excluded.started_at,finished_at=NULL,status='running',added=0,detail=''").bind(job,started).run();
 let result={status:"ok",added:0};
 try{
  await ensureSchema(db);await initAI(db);
  if(job==="generate"){const stats=await aiStatus(env);
   if((stats.reviewQueue.find(q=>q.status==="pending")?.count||0)>=100){
    const review=await reviewDrafts(env);result={...review,status:"backlog_"+review.status,added:review.approved};
   }else{const drafts=await generateDrafts(env);result={status:drafts?"drafts_created":"no_new_drafts",added:0,drafts};}}
  else if(job==="review"){const review=await reviewDrafts(env);result={...review,added:review.approved};}
  else{
   const n=await db.prepare("SELECT (SELECT COUNT(*) FROM questions WHERE active=1)+(SELECT COUNT(*) FROM ai_drafts WHERE approved=1) AS count").first();
   const minute=new Date(event.scheduledTime).getUTCMinutes();
   if(n.count<4950||minute===15||minute===45)result=await importWikidata(env);else result={status:"target_reached",added:0};
  }
 }catch(e){const msg=String(e);console.error("Bank job "+job,msg);result={status:"error",added:0,reason:/quota|limit|exceed/i.test(msg)?"resource_limit":/D1|SQL/i.test(msg)?"database_error":"job_error"};}
 await db.prepare("UPDATE bank_jobs SET finished_at=?,status=?,added=?,detail=? WHERE job=? AND started_at=?").bind(new Date().toISOString(),result.status,result.added||0,JSON.stringify(result),job,started).run();
}

async function routeBuzzer(request,env,url){
 if(!env.ROOMS)return json({error:"rooms_binding_missing"},503);
 const origin=request.headers.get("Origin");if(origin&&origin!==url.origin)return json({error:"origin_not_allowed"},403);
 if(url.pathname==="/api/buzzer/create"){
  if(request.method!=="POST")return json({error:"method_not_allowed"},405);
  const code=String(crypto.getRandomValues(new Uint32Array(1))[0]%90000000+10000000);
  url.pathname="/api/buzzer/"+code+"/create";
  return env.ROOMS.get(env.ROOMS.idFromName("buzzer:"+code)).fetch(new Request(url,request));
 }
 const match=url.pathname.match(/^\/api\/buzzer\/([A-F0-9]{8})\/(join|socket|leave)$/);
 if(!match)return json({error:"not_found"},404);
 return env.ROOMS.get(env.ROOMS.idFromName("buzzer:"+match[1])).fetch(request);
}

async function routeControllers(request,env,url){
 if(!env.ROOMS)return json({error:"rooms_binding_missing"},503);
 const origin=request.headers.get("Origin");if(origin&&origin!==url.origin)return json({error:"origin_not_allowed"},403);
 if(url.pathname==="/api/controllers/create"){
  if(request.method!=="POST")return json({error:"method_not_allowed"},405);
  const code=String(crypto.getRandomValues(new Uint32Array(1))[0]%90000000+10000000);
  url.pathname="/api/controllers/"+code+"/create";
  return env.ROOMS.get(env.ROOMS.idFromName("controller:"+code)).fetch(new Request(url,request));
 }
 const match=url.pathname.match(/^\/api\/controllers\/([0-9]{8})\/(lobby|join|socket|leave)$/);
 if(!match)return json({error:"not_found"},404);
 return env.ROOMS.get(env.ROOMS.idFromName("controller:"+match[1])).fetch(request);
}
