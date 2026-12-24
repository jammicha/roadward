// Roadward packing list builder: turns trip inputs into a grouped packing list.
(function (root) {
  'use strict';
  function pack(trip) {
    var groups = [];
    var car = ["Driver's license, registration and insurance card",
      "Phone charger and car mount",
      "Spare tire, jack and jumper cables"];
    if ((trip.snow !== null && trip.snow > 0) || (trip.low !== null && trip.low <= 25)) {
      car.push("Ice scraper and snow brush", "Blankets", "Small shovel",
        "Tire chains, where the law asks for them");
    }
    groups.push({ title: "Car", items: car });

    var clothes = [];
    if (trip.nights > 0) clothes.push("Clothes for " + trip.days + " days");
    if (trip.low !== null && trip.low <= 45) clothes.push("Warm coat");
    if (trip.low !== null && trip.low <= 32) clothes.push("Hat and gloves");
    if (trip.high !== null && trip.high >= 80) clothes.push("Sun hat and sunscreen");
    if (trip.rain !== null && trip.rain >= 40) clothes.push("Rain jacket");
    if (clothes.length) groups.push({ title: "Clothes", items: clothes });

    var snacks = ["Refillable water bottles", "Snacks that don't melt"];
    if ((trip.high !== null && trip.high >= 90) || (trip.low !== null && trip.low <= 25)) {
      snacks.push("Extra gallon of water");
    }
    groups.push({ title: "Snacks and water", items: snacks });

    if (trip.camp && trip.nights > 0) {
      var camp = ["Tent, stakes and ground sheet", "Sleeping bags and pads",
        "Headlamp and spare batteries", "Stove, fuel and lighter"];
      if (trip.low !== null && trip.low <= 40) camp.push("Extra warm layer for sleeping");
      groups.push({ title: "Camping", items: camp });
    }

    var fun = ["Road trip playlist, downloaded"];
    if (trip.days > 1) fun.push("Swimsuit, in case there's a pool");
    groups.push({ title: "Fun", items: fun });

    return groups;
  }
  var api = { pack: pack };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.RoadwardPacking = api;
})(typeof window !== 'undefined' ? window : this);