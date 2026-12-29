// Goodname's own people-search list: the sites that show address, phone, and relatives to anyone.
// Facts only (domain, opt-out page, what the site asks for). Our own removal steps live in brokers.ts.
// Priority follows the order people-search removal guides agree on: crucial sites feed many others.
import type { BrokerSeed } from "./brokers";

export const PEOPLE_SEARCH: BrokerSeed[] = [
 {
  "domain": "beenverified.com",
  "name": "BeenVerified",
  "category": "people_search",
  "priority": "crucial",
  "method": "form",
  "requires": [
   "email_confirm"
  ],
  "optout_url": "https://www.beenverified.com/app/optout/search",
  "search_url": "https://www.beenverified.com/app/optout/search",
  "privacy_email": null
 },
 {
  "domain": "checkpeople.com",
  "name": "CheckPeople",
  "category": "people_search",
  "priority": "crucial",
  "method": "form",
  "requires": [],
  "optout_url": "https://checkpeople.com/privacy-rights",
  "search_url": null,
  "privacy_email": null
 },
 {
  "domain": "clustal.org",
  "name": "Clustal",
  "category": "people_search",
  "priority": "crucial",
  "method": "form",
  "requires": [
   "listing_url"
  ],
  "optout_url": "https://www.clustal.org/privacy-control",
  "search_url": null,
  "privacy_email": null
 },
 {
  "domain": "intelius.com",
  "name": "Intelius",
  "category": "people_search",
  "priority": "crucial",
  "method": "form",
  "requires": [
   "email_confirm"
  ],
  "optout_url": "https://suppression.peopleconnect.us/login",
  "search_url": "https://www.intelius.com/",
  "privacy_email": "support@mailer.intelius.com"
 },
 {
  "domain": "menstoppingviolence.org",
  "name": "Men Stopping Violence",
  "category": "people_search",
  "priority": "crucial",
  "method": "form",
  "requires": [
   "email_confirm",
   "listing_url"
  ],
  "optout_url": "https://www.menstoppingviolence.org/opt-out/",
  "search_url": "https://www.menstoppingviolence.org/people/",
  "privacy_email": null
 },
 {
  "domain": "mylife.com",
  "name": "MyLife",
  "category": "people_search",
  "priority": "crucial",
  "method": "form",
  "requires": [
   "phone"
  ],
  "optout_url": "https://www.mylife.com/privacyrequest",
  "search_url": "https://www.mylife.com",
  "privacy_email": "privacy@mylife.com"
 },
 {
  "domain": "nuwber.com",
  "name": "Nuwber",
  "category": "people_search",
  "priority": "crucial",
  "method": "form",
  "requires": [],
  "optout_url": "https://nuwber.com/removal/link",
  "search_url": "https://nuwber.com/",
  "privacy_email": "support@nuwber.com"
 },
 {
  "domain": "smartbackgroundchecks.com",
  "name": "SmartBackgroundChecks",
  "category": "people_search",
  "priority": "crucial",
  "method": "form",
  "requires": [],
  "optout_url": "https://www.smartbackgroundchecks.com/optout",
  "search_url": null,
  "privacy_email": null
 },
 {
  "domain": "spokeo.com",
  "name": "Spokeo",
  "category": "people_search",
  "priority": "crucial",
  "method": "form",
  "requires": [
   "email_confirm",
   "listing_url",
   "paid"
  ],
  "optout_url": "https://www.spokeo.com/optout",
  "search_url": null,
  "privacy_email": null
 },
 {
  "domain": "thatsthem.com",
  "name": "That's Them",
  "category": "people_search",
  "priority": "crucial",
  "method": "form",
  "requires": [],
  "optout_url": "https://thatsthem.com/optout",
  "search_url": null,
  "privacy_email": null
 },
 {
  "domain": "whitepages.com",
  "name": "White Pages",
  "category": "people_search",
  "priority": "crucial",
  "method": "form",
  "requires": [
   "paid",
   "phone"
  ],
  "optout_url": "https://www.whitepages.com/suppression_requests",
  "search_url": null,
  "privacy_email": null
 },
 {
  "domain": "acxiom.com",
  "name": "Acxiom",
  "category": "marketing",
  "priority": "high",
  "method": "form",
  "requires": [],
  "optout_url": "https://www.acxiom.com/optout/",
  "search_url": null,
  "privacy_email": "Datenschutz@acxiom.com"
 },
 {
  "domain": "ancestry.com",
  "name": "Ancestry.com",
  "category": "people_search",
  "priority": "high",
  "method": "form",
  "requires": [],
  "optout_url": "https://support.ancestry.com/s/reportissue?language=en_US",
  "search_url": null,
  "privacy_email": null
 },
 {
  "domain": "familytreenow.com",
  "name": "FamilyTreeNow",
  "category": "people_search",
  "priority": "high",
  "method": "form",
  "requires": [],
  "optout_url": "https://www.familytreenow.com/optout",
  "search_url": null,
  "privacy_email": null
 },
 {
  "domain": "fastpeoplesearch.com",
  "name": "FastPeopleSearch.com",
  "category": "people_search",
  "priority": "high",
  "method": "form",
  "requires": [],
  "optout_url": "https://www.fastpeoplesearch.com/optout",
  "search_url": "https://www.fastpeoplesearch.com/",
  "privacy_email": null
 },
 {
  "domain": "usphonebook.com",
  "name": "USPhoneBook",
  "category": "people_search",
  "priority": "high",
  "method": "form",
  "requires": [],
  "optout_url": "https://www.usphonebook.com/opt-out/",
  "search_url": null,
  "privacy_email": null
 },
 {
  "domain": "archives.com",
  "name": "Archives",
  "category": "people_search",
  "priority": "normal",
  "method": "form",
  "requires": [],
  "optout_url": "https://www.archives.com/Optout",
  "search_url": null,
  "privacy_email": null
 },
 {
  "domain": "classmates.com",
  "name": "Classmates.com",
  "category": "people_search",
  "priority": "normal",
  "method": "account",
  "requires": [],
  "optout_url": "https://help.classmates.com/hc/en-us/articles/115002224171-How-can-I-cancel-my-membership-",
  "search_url": null,
  "privacy_email": null
 },
 {
  "domain": "cyberbackgroundchecks.com",
  "name": "Cyber Background Checks",
  "category": "people_search",
  "priority": "normal",
  "method": "form",
  "requires": [],
  "optout_url": "https://www.cyberbackgroundchecks.com/removal",
  "search_url": null,
  "privacy_email": null
 },
 {
  "domain": "everyjoe.com",
  "name": "EveryJoe",
  "category": "people_search",
  "priority": "normal",
  "method": "form",
  "requires": [],
  "optout_url": "https://www.everyjoe.com/do-not-sell/",
  "search_url": null,
  "privacy_email": null
 },
 {
  "domain": "facecheck.id",
  "name": "Facecheck",
  "category": "people_search",
  "priority": "normal",
  "method": "form",
  "requires": [],
  "optout_url": "https://facecheck.id/Face-Search/RemoveMyPhotos",
  "search_url": "https://facecheck.id/Face-Search/RemoveMyPhotos",
  "privacy_email": null
 },
 {
  "domain": "familysearch.org",
  "name": "FamilySearch",
  "category": "people_search",
  "priority": "normal",
  "method": "form",
  "requires": [],
  "optout_url": "https://submit-irm.trustarc.com/services/validation/b8d6e704-e5b1-42a0-9f86-bbdec35939a1",
  "search_url": "https://www.familysearch.org/search/",
  "privacy_email": null
 },
 {
  "domain": "freepeopledirectory.com",
  "name": "FreePeopleDirectory",
  "category": "people_search",
  "priority": "normal",
  "method": "form",
  "requires": [],
  "optout_url": "https://www.spokeo.com/optout",
  "search_url": "https://www.freepeopledirectory.com",
  "privacy_email": null
 },
 {
  "domain": "infotracer.com",
  "name": "InfoTracer",
  "category": "people_search",
  "priority": "normal",
  "method": "form",
  "requires": [],
  "optout_url": "https://infotracer.com/optout/",
  "search_url": "https://www.infotracer.com",
  "privacy_email": null
 },
 {
  "domain": "nationalpublicdata.com",
  "name": "National Public Data",
  "category": "people_search",
  "priority": "normal",
  "method": "form",
  "requires": [],
  "optout_url": "https://nationalpublicdata.com/optout.html",
  "search_url": "https://nationalpublicdata.com/search",
  "privacy_email": null
 },
 {
  "domain": "peoplebyname.com",
  "name": "PeopleByName",
  "category": "people_search",
  "priority": "normal",
  "method": "form",
  "requires": [],
  "optout_url": "https://www.peoplebyname.com/remove.php",
  "search_url": "https://www.peoplebyname.com/people",
  "privacy_email": null
 },
 {
  "domain": "peoplesearchnow.com",
  "name": "PeopleSearchNow",
  "category": "people_search",
  "priority": "normal",
  "method": "form",
  "requires": [],
  "optout_url": "https://www.peoplesearchnow.com/opt-out",
  "search_url": null,
  "privacy_email": null
 },
 {
  "domain": "pimeyes.com",
  "name": "PimEyes",
  "category": "people_search",
  "priority": "normal",
  "method": "form",
  "requires": [
   "id"
  ],
  "optout_url": "https://pimeyes.com/en/opt-out-request-form",
  "search_url": null,
  "privacy_email": null
 },
 {
  "domain": "privateeye.com",
  "name": "PrivateEye",
  "category": "people_search",
  "priority": "normal",
  "method": "form",
  "requires": [],
  "optout_url": "https://www.privateeye.com/removal",
  "search_url": "https://www.privateeye.com/",
  "privacy_email": null
 },
 {
  "domain": "privaterecords.net",
  "name": "PrivateRecords",
  "category": "people_search",
  "priority": "normal",
  "method": "form",
  "requires": [],
  "optout_url": "https://www.privaterecords.net/api/helper/optOutLight/search",
  "search_url": "https://www.privaterecords.net/name/landing",
  "privacy_email": null
 },
 {
  "domain": "propertyrecs.com",
  "name": "PropertyRecs",
  "category": "people_search",
  "priority": "normal",
  "method": "form",
  "requires": [],
  "optout_url": "https://dashboard.propertyrecs.com/opt-out",
  "search_url": null,
  "privacy_email": null
 },
 {
  "domain": "searchbug.com",
  "name": "Searchbug",
  "category": "people_search",
  "priority": "normal",
  "method": "other",
  "requires": [
   "paid"
  ],
  "optout_url": null,
  "search_url": null,
  "privacy_email": null
 },
 {
  "domain": "searchpeoplefree.com",
  "name": "SearchPeopleFree",
  "category": "people_search",
  "priority": "normal",
  "method": "form",
  "requires": [],
  "optout_url": "https://www.searchpeoplefree.com/opt-out",
  "search_url": null,
  "privacy_email": null
 },
 {
  "domain": "searchquarry.com",
  "name": "SearchQuarry",
  "category": "people_search",
  "priority": "normal",
  "method": "form",
  "requires": [],
  "optout_url": "https://members.searchquarry.com/removeMyData/",
  "search_url": null,
  "privacy_email": null
 },
 {
  "domain": "socialcatfish.com",
  "name": "Social Catfish",
  "category": "people_search",
  "priority": "normal",
  "method": "form",
  "requires": [
   "email_confirm"
  ],
  "optout_url": "https://socialcatfish.com/opt-out/",
  "search_url": null,
  "privacy_email": null
 },
 {
  "domain": "spyfly.com",
  "name": "SpyFly",
  "category": "people_search",
  "priority": "normal",
  "method": "form",
  "requires": [
   "paid"
  ],
  "optout_url": "https://www.spyfly.com/help-center/privacy-requests",
  "search_url": null,
  "privacy_email": "support@spyfly.com"
 },
 {
  "domain": "truepeoplesearch.com",
  "name": "TruePeopleSearch.com",
  "category": "people_search",
  "priority": "normal",
  "method": "form",
  "requires": [],
  "optout_url": "https://www.truepeoplesearch.com/removal",
  "search_url": null,
  "privacy_email": null
 },
 {
  "domain": "truepeoplesearch.net",
  "name": "TruePeopleSearch.net",
  "category": "people_search",
  "priority": "normal",
  "method": "form",
  "requires": [],
  "optout_url": "https://docs.google.com/forms/d/e/1FAIpQLSeCPggzv4iXE20iUjcr6vdVWxBOblCyGwDLcO-jZA5j2YF5fQ/viewform",
  "search_url": null,
  "privacy_email": null
 },
 {
  "domain": "unpan.org",
  "name": "United Nations Public Administration Network",
  "category": "people_search",
  "priority": "normal",
  "method": "form",
  "requires": [
   "email_confirm"
  ],
  "optout_url": "https://unpan.org/opt-out",
  "search_url": null,
  "privacy_email": null
 },
 {
  "domain": "unitedstatesphonebook.com",
  "name": "United States Phone Book",
  "category": "people_search",
  "priority": "normal",
  "method": "form",
  "requires": [],
  "optout_url": "https://www.unitedstatesphonebook.com/contact.php",
  "search_url": null,
  "privacy_email": null
 },
 {
  "domain": "unmask.com",
  "name": "UnMask",
  "category": "people_search",
  "priority": "normal",
  "method": "form",
  "requires": [
   "email_confirm"
  ],
  "optout_url": "https://unmask.com/opt-out/",
  "search_url": null,
  "privacy_email": null
 },
 {
  "domain": "usa-people-search.com",
  "name": "USA People Search",
  "category": "people_search",
  "priority": "normal",
  "method": "form",
  "requires": [],
  "optout_url": "https://www.usa-people-search.com/removal",
  "search_url": "https://www.usa-people-search.com/",
  "privacy_email": null
 },
 {
  "domain": "veripages.com",
  "name": "Veripages",
  "category": "people_search",
  "priority": "normal",
  "method": "form",
  "requires": [
   "email_confirm",
   "listing_url"
  ],
  "optout_url": "https://veripages.com/inner/control-privacy",
  "search_url": null,
  "privacy_email": null
 },
 {
  "domain": "voterrecords.com",
  "name": "VoterRecords",
  "category": "people_search",
  "priority": "normal",
  "method": "form",
  "requires": [],
  "optout_url": null,
  "search_url": null,
  "privacy_email": null
 },
 {
  "domain": "zoominfo.com",
  "name": "ZoomInfo",
  "category": "b2b",
  "priority": "normal",
  "method": "form",
  "requires": [],
  "optout_url": "https://privacyrequest.zoominfo.com/remove/verify",
  "search_url": null,
  "privacy_email": null
 }
];
