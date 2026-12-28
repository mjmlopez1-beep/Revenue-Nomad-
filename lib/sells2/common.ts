/**
 * Two word lists for taking people out of a page's words (lib/sells2/text.ts), about nobody. Pure.
 *
 *   COMMON     everyday words of company websites: two of them beside each other ("View Catalog") are no name
 *   ALSO_NAMES words that are family names as well: one of them never shows that the word beside it is no name ("Vera Banks")
 */
const words = (s: string): ReadonlySet<string> => new Set(s.split(/\s+/).filter(Boolean));
export const COMMON = words(`
an do so no he me studies frequently password lost careers skip resource notice blog policy cart menu quote faq faqs united states state national award awards winning events webinar podcast
ability able about above accelerate accept accepted access accessible account accountability accountable accounts accurate achieve acquisition across act action actionable actions active activity
actually ad add addition additional address addressing administrative ads advanced advantage advertisements advice advisor affordable after again against agent ages ago agree ahead alerts align
aligned all allow allowing allows along alongside already also always amazing amount analysis analyze announcements annual annually another answer answers any anyone anything anywhere app application
applications apply appointment approach approval approve approximately apps are area areas around articles artificial as ask asked assistant at attention audit automate automated automatically
availability available average away back backed background bar base basic be because become becomes been before began beginning behavior behavioral behind being believe below benefit benefits better
between beyond big biggest billing billion board book books both bounce brand brief bring bringing brings broken browser budget build builder builds built business busy but buying by calendar call
called calls came campaign campaigns can cannot capabilities capability capacity card career carry cases cash category center certain challenge challenges change changed changes changing channels chat
check checking children choice choices choose claim claims clarity class classified clear click clicked clicking clicks client clients close closely cloud coaching code collaboration collect
collecting color com combination combine combined combines come comes comfortable coming commitment committed common communication communications company compassion complete completed complex
complexity compliance complicated comprehensive conditions confidence confident connect connected connecting connection connections connects consent consistent consistently consultant consumers
contact context continue continues contracts convenient conversation conversations conversion convert cookie cookies core cost costs could count countries country counts courses cover coverage covered
craft create created creating crew critical culture current currently custom customers customized cut cycle daily date days deal decade decades decision decisions dedicated deeper deeply define degree
deliver delivered delivering delivers delivery demand demo designed designs detailed details detection determine develop developed developing development did difference different direction directly
discipline display disruption diverse doctors document documentation documents does doing domain done door down drive driven drives driving due during dynamic each earned ease easier easily easy
economic ecosystem edge effective effectively effectiveness efficiency efficient efficiently efforts electronic else email emails embedded emergency emerging employee employees employers empower
empowering enable enabling end engage engaged engagement engine engineered engineers enhance enough ensure ensuring enter entire entry environment especially essential establish established estimate
even event ever every everyday everyone everything exactly example excellence exceptional exciting exclusive execute execution executives exist existing exists expand expanding expansion expect
expectations experience experienced experiences expert expertise experts explain explore extra extremely face facility families family fast faster favorite feature features feedback feel feels fees
felt few file files fill final finances financing find finding firm first fit five fix flow focus focused focusing follow following for forecasting form forms forward found foundation founded founder
founders founding four free friendly from front full fully function functionalities functions funding further future game gap gaps generation get gets getting give gives giving global globe go goal
goals goes going got governance great greater grew ground grounded group grow growing grown guarantee guest guidance guide guided guides had hand handle handled handles handling hands happen happening
happens happy hard has have having healthy held hello help helped helping helps her here hidden high highest highly him hire hiring his history holds honored hour hours how human humans hundreds idea
ideal ideas identifiable identify identity if immediate immediately impact implement implementation important improve improvement improving in inbox include includes including income increase
incredibly independent indexes individual individuals industries info informed initiatives innovative inquiries inside insight insights instant instantly instead integrated integration integrations
integrity intellectual intelligence intent interact interactions interest internal into investing investment investments investor investors is issues it items its itself job jobs join joined joining
joins journey just keep keeping keeps kept key kind know knowledge known labor landscape language large largest last lasting late later latest launch launched layer lead leader leadership leading
leads learn least leave led left legacy less let level leverage leveraging library license licensed like limit limited line link links list lives load located locations login longer look looking looks
losing loss lot low made main maintain maintenance make makes making manage manager managing manual many market markets match material matter matters mean meaningful means measurable measure meet
meeting member members membership mental menu message messages metal metrics million mind mindset minute minutes mission mobile mode model modeling models modern moment moments money month monthly
months more most move moves moving much multiple must my name national natural navigate navigation near nearest nearly necessary need needed needs network never new newsletter next not nothing now
number numbers objectives of off offer offering offers office offices often old on onboarding once one ongoing only open opening openings opens operate operating operation operational opportunities
opportunity optimization optimize option options or order orders organization others our out outcome outcomes output outside outstanding over overall oversee overview own owner ownership pages paid
paper part partner partnering partners partnership parts party passionate path patient patients pay paying payment payroll per perform performance period person personalize personalized personally
phone physical pick picture pipeline place placed plan planning platform platforms playbooks please plus pm point policies policy portal portfolio position positions positive possible potential
powered powerful practical practice preferences preferred prepare presence present press prevent previous previously pricing primary principles prior priorities prioritize privacy proactive problem
problems process processes processing produce production productivity profit profitability profitable program programs progress project projects promises promote proof properly proprietary protect
protected protection proud proven provide provided provides providing purchase purpose purposes put puts qualified quality question questions quickly quote raising range rare rate rates rather rating
reach readiness ready reality really receive received recent recently recognition recognize recognized recommend recommendations record records reduce reduced region regional registered regulations
related relationship relationships releases relevant reliability reliable rely remove reply report reporting reports reputation request requests require required requirements requires reserved
resilience resources respect response responsible responsive result results retention return returns review reviews right rights risk risks roadmap role roles room rules run running runs safe safety
sale same satisfaction save saved savings saw say scalable scale scaling schedule scheduled scheduling scope score scratch seamless seamlessly search seconds sectors secure seen sees select sell send
sent serve served serves serving session sessions set sets setting settings setup several shape shaping share shared sharing she sheet shipping shop shopping should show shows side sign signed
significant signing similar simple simplify since single site six size sizes skills slow smart smarter smoothly solution solutions solve solving some someone something soon source space spanning
special specialist specialists specialize specialized specific speed spend spending spent spot stability stack staff stage stages stand standard standards start started starting starts states status
stay stays step steps still stop stored stories story straight strategic strategies strategy streamline strengthen strengthening stress stronger structure students studies study style submission
submit submitting subscribers subscribing subscriptions succeed successful successfully such suite supported supporting supports sure surprise sustainability sustainable sync system tab table tailored
take taken takes talk target tasks team technical technologies tell templates terms test text th than that their them themselves then therapy there these they thing things think thinking third this
those thought thousands three thrive through throughout ticket tied time times tips to today together too took tool top total touch toward track tracking trade trademarks traditional traffic trained
transactions transform transformation translate transparency transparent treated treatment trends true truly trust trusted try trying turn turning turns two type types typically under understand
understanding understands unique units unless until up upcoming update updates upon us use used user users uses using valid validation valuable value values variety various vary vendor verification
verify very via video videos view virtual visibility vision visit visited visitor visitors visits voice volume wait waiting want was watch way ways we web webinars website websites week weekly weeks
well went were what when whenever where wherever whether which while who whole why wide width will window with within without won work worked workflow workflows workforce working workplace works world
worldwide would write year years yet you your yours yourself zip
`);
export const ALSO_NAMES = words(`
baker ball banks bell best bird bishop black block bond booth brick bridges bright brook brooks brown bush carter case chase child church cook cooper court crane cross day dean diamond drake early
english farmer field fields fisher fleet ford foster fox french friend frost gardner german gift glass gold golden good grant gray green grey hear hill holland hope house hunt hunter king knight lamb
lane law little long love major marine marsh marshall mason may mill miller mills moon noble pace page pain park parker parks past peace peters pool porter post power price print quick read reed rice
rich river rivers rose rush sanders see self sharp shepherd short silver singer small smith snow steel stone street strong swift taylor temple train turner walker ward water waters wells west white
win winter wise wolf wood woods young
`);
