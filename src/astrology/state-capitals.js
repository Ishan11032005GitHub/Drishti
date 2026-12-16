'use strict';
/* Closest-reference fallback: Indian state / union-territory capitals, used only when a smaller birthplace cannot be found. */
const STATE_CAPITALS={
  'andhra pradesh':['Vijayawada',16.5062,80.648],'arunachal pradesh':['Itanagar',27.0844,93.6053],'assam':['Guwahati',26.1445,91.7362],
  'bihar':['Patna',25.5941,85.1376],'chhattisgarh':['Raipur',21.2514,81.6296],'chattisgarh':['Raipur',21.2514,81.6296],'chattishgarh':['Raipur',21.2514,81.6296],
  'delhi':['New Delhi',28.6139,77.209],'goa':['Panaji',15.4909,73.8278],'gujarat':['Gandhinagar',23.2156,72.6369],'haryana':['Chandigarh',30.7333,76.7794],
  'himachal pradesh':['Shimla',31.1048,77.1734],'jammu and kashmir':['Srinagar',34.0837,74.7973],'jharkhand':['Ranchi',23.3441,85.3096],
  'karnataka':['Bengaluru',12.9716,77.5946],'kerala':['Thiruvananthapuram',8.5241,76.9366],'madhya pradesh':['Bhopal',23.2599,77.4126],
  'maharashtra':['Mumbai',19.076,72.8777],'manipur':['Imphal',24.817,93.9368],'meghalaya':['Shillong',25.5788,91.8933],'mizoram':['Aizawl',23.7271,92.7176],
  'nagaland':['Kohima',25.6747,94.1086],'odisha':['Bhubaneswar',20.2961,85.8245],'orissa':['Bhubaneswar',20.2961,85.8245],'punjab':['Chandigarh',30.7333,76.7794],
  'rajasthan':['Jaipur',26.9124,75.7873],'sikkim':['Gangtok',27.3314,88.6138],'tamil nadu':['Chennai',13.0827,80.2707],'telangana':['Hyderabad',17.385,78.4867],
  'tripura':['Agartala',23.8315,91.2868],'uttar pradesh':['Lucknow',26.8467,80.9462],'uttarakhand':['Dehradun',30.3165,78.0322],'west bengal':['Kolkata',22.5726,88.3639]
};
function stateCapital(name){
  const key=String(name||'').trim().toLowerCase().replace(/\s+/g,' '),hit=STATE_CAPITALS[key];
  return hit?{label:`${hit[0]}, ${String(name).trim().replace(/\b\w/g,c=>c.toUpperCase())}, India`,latitude:hit[1],longitude:hit[2],timeZone:'Asia/Kolkata',countryCode:'IN',approximate:true,reference:hit[0]}:null;
}
module.exports={STATE_CAPITALS,stateCapital};
