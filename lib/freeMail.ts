/** The mail providers a person's own address is at. None of them is the website of whoever writes from it. Pure, for the browser too. */
const FREE_MAIL = new Set(
  [
    "gmail.com", "googlemail.com", "outlook.com", "hotmail.com", "live.com", "msn.com", "yahoo.com", "ymail.com", "rocketmail.com", "icloud.com", "me.com", "mac.com",
    "aol.com", "proton.me", "protonmail.com", "protonmail.ch", "pm.me", "gmx.com", "gmx.de", "gmx.net", "mail.com", "zoho.com", "zohomail.com", "yandex.com", "yandex.ru",
    "hey.com", "fastmail.com", "fastmail.fm", "qq.com", "163.com", "126.com", "web.de", "t-online.de", "comcast.net", "verizon.net", "att.net", "sbcglobal.net",
    "bellsouth.net", "cox.net", "charter.net", "btinternet.com", "orange.fr", "free.fr", "laposte.net", "libero.it", "hotmail.co.uk", "yahoo.co.uk", "outlook.co.uk",
    "live.co.uk", "hotmail.fr", "yahoo.fr", "tutanota.com", "tuta.io", "duck.com", "privaterelay.appleid.com", "mail.ru", "inbox.com", "naver.com", "rediffmail.com",
    "shaw.ca", "rogers.com", "sympatico.ca", "bigpond.com", "optusnet.com.au", "xtra.co.nz", "seznam.cz", "wp.pl", "o2.pl", "interia.pl",
  ],
);

export const isFreeMail = (domain: string) => FREE_MAIL.has(domain.toLowerCase());
