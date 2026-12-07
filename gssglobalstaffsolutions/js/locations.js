/* Location reference data: countries 1—N regions 1—N cities.
   Mirrors the countries, regions and cities tables. A prototype stand-in
   for the real reference tables, so only ACTIVE rows are listed. */
(function () {
  // [region_code, region_name, [[city_name, postal_code], ...]]
  const COUNTRIES = [
    {
      name: "Philippines", currency: "PHP", regions: [
        ["NCR", "Metro Manila", [["Manila", "1000"], ["Makati", "1200"], ["Quezon City", "1100"], ["Taguig", "1630"], ["Pasig", "1600"], ["Mandaluyong", "1550"], ["Parañaque", "1700"], ["Muntinlupa", "1770"]]],
        ["CAR", "Cordillera", [["Baguio", "2600"], ["La Trinidad", "2601"]]],
        ["I", "Ilocos", [["San Fernando, La Union", "2500"], ["Laoag", "2900"], ["Vigan", "2700"], ["Dagupan", "2400"]]],
        ["II", "Cagayan Valley", [["Tuguegarao", "3500"], ["Santiago", "3311"]]],
        ["III", "Central Luzon", [["Angeles", "2009"], ["Clark", "2023"], ["San Fernando, Pampanga", "2000"], ["Olongapo", "2200"], ["Malolos", "3000"]]],
        ["IV-A", "Calabarzon", [["Santa Rosa", "4026"], ["Calamba", "4027"], ["Lipa", "4217"], ["Batangas City", "4200"], ["Antipolo", "1870"], ["Lucena", "4301"]]],
        ["IV-B", "Mimaropa", [["Puerto Princesa", "5300"], ["Calapan", "5200"]]],
        ["V", "Bicol", [["Legazpi", "4500"], ["Naga", "4400"]]],
        ["VI", "Western Visayas", [["Iloilo City", "5000"], ["Bacolod", "6100"], ["Roxas", "5800"]]],
        ["VII", "Central Visayas", [["Cebu City", "6000"], ["Mandaue", "6014"], ["Lapu-Lapu", "6015"], ["Dumaguete", "6200"], ["Tagbilaran", "6300"]]],
        ["VIII", "Eastern Visayas", [["Tacloban", "6500"], ["Ormoc", "6541"]]],
        ["IX", "Zamboanga Peninsula", [["Zamboanga City", "7000"], ["Dipolog", "7100"]]],
        ["X", "Northern Mindanao", [["Cagayan de Oro", "9000"], ["Iligan", "9200"]]],
        ["XI", "Davao Region", [["Davao City", "8000"], ["Tagum", "8100"]]],
        ["XII", "Soccsksargen", [["General Santos", "9500"], ["Koronadal", "9506"]]],
        ["XIII", "Caraga", [["Butuan", "8600"], ["Surigao", "8400"]]],
        ["BARMM", "Bangsamoro", [["Cotabato City", "9600"], ["Marawi", "9700"]]],
      ],
    },
    {
      name: "Australia", currency: "AUD", regions: [
        ["NSW", "New South Wales", [["Sydney", "2000"], ["Newcastle", "2300"], ["Wollongong", "2500"]]],
        ["VIC", "Victoria", [["Melbourne", "3000"], ["Geelong", "3220"], ["Ballarat", "3350"]]],
        ["QLD", "Queensland", [["Brisbane", "4000"], ["Gold Coast", "4217"], ["Cairns", "4870"]]],
        ["WA", "Western Australia", [["Perth", "6000"], ["Fremantle", "6160"]]],
        ["SA", "South Australia", [["Adelaide", "5000"]]],
        ["TAS", "Tasmania", [["Hobart", "7000"], ["Launceston", "7250"]]],
        ["ACT", "Australian Capital Territory", [["Canberra", "2600"]]],
        ["NT", "Northern Territory", [["Darwin", "0800"]]],
      ],
    },
    {
      name: "New Zealand", currency: "NZD", regions: [
        ["AUK", "Auckland", [["Auckland", "1010"]]],
        ["WGN", "Wellington", [["Wellington", "6011"], ["Lower Hutt", "5010"]]],
        ["CAN", "Canterbury", [["Christchurch", "8011"]]],
        ["WKO", "Waikato", [["Hamilton", "3204"]]],
      ],
    },
    {
      name: "India", currency: "INR", regions: [
        ["MH", "Maharashtra", [["Mumbai", "400001"], ["Pune", "411001"]]],
        ["KA", "Karnataka", [["Bengaluru", "560001"], ["Mysuru", "570001"]]],
        ["TN", "Tamil Nadu", [["Chennai", "600001"], ["Coimbatore", "641001"]]],
        ["TG", "Telangana", [["Hyderabad", "500001"]]],
        ["DL", "Delhi", [["New Delhi", "110001"]]],
      ],
    },
    {
      name: "Vietnam", currency: "VND", regions: [
        ["HN", "Hanoi", [["Hanoi", "100000"]]],
        ["SG", "Ho Chi Minh City", [["Ho Chi Minh City", "700000"]]],
        ["DN", "Da Nang", [["Da Nang", "550000"]]],
      ],
    },
    {
      name: "Indonesia", currency: "IDR", regions: [
        ["JK", "Jakarta", [["Jakarta", "10110"]]],
        ["JB", "West Java", [["Bandung", "40111"], ["Bekasi", "17111"]]],
        ["BA", "Bali", [["Denpasar", "80111"]]],
      ],
    },
    {
      name: "Malaysia", currency: "MYR", regions: [
        ["KUL", "Kuala Lumpur", [["Kuala Lumpur", "50000"]]],
        ["SGR", "Selangor", [["Petaling Jaya", "46000"], ["Shah Alam", "40000"]]],
        ["PNG", "Penang", [["George Town", "10000"]]],
      ],
    },
    {
      name: "Singapore", currency: "SGD", regions: [
        ["SG-01", "Central", [["Singapore", null]]],
      ],
    },
    {
      name: "Colombia", currency: "COP", regions: [
        ["DC", "Bogotá", [["Bogotá", "110111"]]],
        ["ANT", "Antioquia", [["Medellín", "050001"]]],
        ["VAC", "Valle del Cauca", [["Cali", "760001"]]],
      ],
    },
    {
      name: "South Africa", currency: "ZAR", regions: [
        ["GP", "Gauteng", [["Johannesburg", "2000"], ["Pretoria", "0002"]]],
        ["WC", "Western Cape", [["Cape Town", "8001"]]],
        ["KZN", "KwaZulu-Natal", [["Durban", "4001"]]],
      ],
    },
  ];

  window.GSS_GEO = COUNTRIES.map((c) => ({
    name: c.name,
    currency: c.currency,
    regions: c.regions.map(([code, name, cities]) => ({
      code, name,
      cities: cities.map(([cityName, postal]) => ({ name: cityName, postal })),
    })),
  }));
})();
