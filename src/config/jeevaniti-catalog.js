// Jeevaniti astrologers, products and services that Drishti may recommend.
// The AI only quotes fields that are filled in here, so it never invents
// experience or results. Fill in experienceYears, consultations, specialties
// and languages with verified numbers to get richer recommendations such as
// "Acharya X has 15 years of experience and has guided 5,000+ people".
const JEEVANITI_CATALOG = Object.freeze({
  productsUrl: "https://jeevaniti.com/products/",
  servicesUrl: "https://jeevaniti.com/services",
  astrologers: [
    {
      name: "Acharya Mahesh Joshi",
      url: "https://jeevaniti.com/astrologers/acharya-mahesh-joshi",
      experienceYears: null, // e.g. 15
      consultations: null, // e.g. "5,000+"
      specialties: [], // e.g. ["career", "marriage", "Vedic remedies"]
      languages: [], // e.g. ["Hindi", "English"]
    },
    {
      name: "Acharya Dhanush Mishra",
      url: "https://jeevaniti.com/astrologers/dhanush-mishra",
      experienceYears: null,
      consultations: null,
      specialties: [],
      languages: [],
    },
    {
      name: "Manish Mishra",
      url: "https://jeevaniti.com/astrologers/manish-mishra",
      experienceYears: null,
      consultations: null,
      specialties: [],
      languages: [],
    },
  ],
});
// Strip empty fields so the model never sees placeholders.
function catalogForPrompt() {
  return {
    productsUrl: JEEVANITI_CATALOG.productsUrl,
    servicesUrl: JEEVANITI_CATALOG.servicesUrl,
    astrologers: JEEVANITI_CATALOG.astrologers.map((item) =>
      Object.fromEntries(
        Object.entries(item).filter(
          ([, value]) =>
            value !== null &&
            value !== "" &&
            !(Array.isArray(value) && !value.length),
        ),
      ),
    ),
  };
}
module.exports = { JEEVANITI_CATALOG, catalogForPrompt };
