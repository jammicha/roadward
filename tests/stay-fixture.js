// A made-up town with places around it, for the stay tests.
const see = (name, kind, dLat, dLon, views, hours, more) => Object.assign({ name, kind, lat: 40 + dLat, lon: -100 + dLon, views, hours: hours || '', site: hours ? 'https://example.org' : '', blurb: '', article: views ? name : '', thumb: '', phone: '', address: '', fee: '' }, more);
const eat = (name, dLat, dLon, hours, cuisine, kind) => ({ name, kind: kind || 'restaurant', lat: 40 + dLat, lon: -100 + dLon, cuisine: cuisine || '', hours, site: 'https://example.org', phone: '', address: '' });
const places = () => [
  see('Blue Falls', 'Waterfall', 0.03, 0.05, 900), see('Town Museum', 'Museum', 0.01, 0.01, 300, 'We-Su 10:00-17:00'), see('Old Mill', 'Historic site', 0.02, -0.02, 400),
  see('Lake State Park', 'State park', 0.1, 0.15, 1200), see('Lake Overlook', 'Lookout', 0.11, 0.16, 150), see('Little Zoo', 'Zoo', -0.1, 0.05, 700, '09:00-17:00'),
  see('Big City Aquarium', 'Aquarium', -0.7, 0.5, 4000, 'Mo-Su 10:00-18:00'), see('Big City Art Museum', 'Museum', -0.72, 0.52, 2500, 'Tu-Su 10:00-17:00; Mo off'), see('Riverside Garden', 'Garden', -0.69, 0.47, 800),
  see('Red Canyon National Park', 'National park', 0.6, -0.5, 9000, '', { mid: { lat: 40.8, lon: -100.7 }, doors: [[41.1, -100.9, 'North Visitor Center'], [40.6, -100.5, 'South Visitor Center']] }),
  see('Needle Arch', 'Natural arch', 0.82, -0.68, 1100), see('Splash Town', 'Water park', -0.05, -0.05, 600), see('Plain Park', 'Park', 0.02, 0.02, 0, '06:00-22:00'), see('Strike Bowling', 'Bowling', 0.01, 0, 0, '12:00-23:00')
];
const food = () => [
  eat('Main Street Diner', 0.005, 0.002, 'Mo-Su 07:00-21:00', 'american'), eat('Taco Stand', 0.01, 0.01, 'Mo-Sa 11:00-20:00', 'mexican'), eat('Night Grill', 0.002, -0.004, 'Mo-Su 17:00-23:00', 'steak house'),
  eat('Lake Cafe', 0.1, 0.14, 'Mo-Su 08:00-15:00', '', 'cafe'), eat('Harbor Fish', -0.7, 0.49, 'Mo-Su 11:00-22:00', 'seafood'), eat('City Noodles', -0.71, 0.51, 'Tu-Su 11:30-21:00', 'asian'), eat('Scoops', 0.001, 0.001, '11:00-22:00', 'ice cream', 'ice_cream')
];
const towns = [['Midtown', 'NE', 40, -100, 0], ['Big City', 'KS', 39.3, -99.5, 1], ['Canyon Gate', 'NE', 40.6, -100.5, 0]];
const rows = list => list.map(r => [Math.round(r.start), r.type, r.place ? r.place.name : ''].join(' ').trim() + (r.shut ? ' SHUT' : ''));
module.exports = { places, food, towns, rows, base: { lat: 40, lon: -100, name: 'Midtown, NE' }, home: { lat: 41.5, lon: -96, name: 'Home, NE' } };
