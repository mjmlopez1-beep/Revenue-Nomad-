/**
 * Common given names, lower case: how the second reader's text tells "Vera Tran" from "Community Banks" before a page's
 * words leave Merlin (lib/sells2/text.ts withoutPeople). A list of first names in general use, about nobody. Pure.
 */
export const GIVEN: ReadonlySet<string> = new Set(
  (
    "aaron abigail adam ahmed aisha alan albert alex alexander alexis ali alice alison allison amanda amber amit amy ana anders andre andrea andrew andy " +
    "angela anil anita ann anna anthony antonio arjun arthur ashley austin ava barbara ben benjamin beth betty beverly billy blake bob bobby brad bradley " +
    "brandon brenda brian brittany bruce bryan caitlin cameron carl carlos carmen carol carolyn casey catherine charles charlotte chen cheryl chloe chris " +
    "christian christina christine christopher claire courtney craig cynthia dan dana daniel danielle dave david deborah debra denise dennis derek " +
    "derrick diana diane diego donald donna doris dorothy doug douglas drew dylan edward elena elijah elizabeth ella emily emma eric erik erin ethan " +
    "eugene evelyn fatima fernando frances francois frank gabriel gary george gerald gina gloria greg gregory greta hannah hans harold hassan heather " +
    "heidi helen henry hiroshi holly ian ibrahim ingrid isabella jack jacob jacqueline james jamie jane janet janice jasmine jason javier jean jeff " +
    "jeffrey jen jennifer jenny jeremy jerry jesse jessica jill jim joan joe john jonathan jordan jorge jose joseph josh joshua joyce juan judith judy " +
    "julia julie justin karen kate katherine kathleen kathryn katie kayla keisha keith kelly ken kendra kenji kenneth kevin kimberly klaus kristen " +
    "kristin kyle larry lars latoya laura lauren lawrence leah leila liam linda lindsay lindsey lisa liz logan lori lucas lucia lucy luis luke madison " +
    "marcus margaret maria marilyn mark martha mary mason matt matthew megan mei melissa mia michael michelle miguel mike ming mohamed mohammed molly " +
    "monica morgan nancy natalie nathan neha neil nicholas nick nicole noah nora oliver olivia omar owen pablo pamela patricia patrick paul pedro peter " +
    "phil philip pierre pooja priya rachel rafael rahul raj ralph randy ravi raymond rebecca renee ricardo richard rick riley rob robert robin roger " +
    "rohit ronald rosa roy russell ruth ryan sam samantha samuel sandra sanjay sara sarah scott sean sergio sharon shirley sofia sophia stefan stephanie " +
    "stephen steve steven sunita susan sven tamika tara taylor teresa terry theresa thomas tiffany tim timothy tina tom tony tyler vanessa vera veronica " +
    "victoria vijay vikram vincent virginia walter wayne wei william willie yuki yusuf zach zachary zoe"
  ).split(" "),
);
