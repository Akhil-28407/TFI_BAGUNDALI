// Telugu movie catalogue for Tollywood Auction League.
// Row format: [title, year, leadActors, director, genres, rating (/10), popularity (0-100)]
// Ratings and popularity are editorial approximations used for game balance.
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const RAW = [
  // ---------- Pan-India & blockbusters ----------
  ['Baahubali: The Beginning', 2015, 'Prabhas, Rana Daggubati, Anushka Shetty, Tamannaah', 'S. S. Rajamouli', 'Epic/Action/Fantasy', 8.0, 98],
  ['Baahubali 2: The Conclusion', 2017, 'Prabhas, Rana Daggubati, Anushka Shetty', 'S. S. Rajamouli', 'Epic/Action/Fantasy', 8.2, 100],
  ['RRR', 2022, 'N. T. Rama Rao Jr., Ram Charan, Alia Bhatt', 'S. S. Rajamouli', 'Period/Action/Drama', 7.8, 100],
  ['Pushpa: The Rise', 2021, 'Allu Arjun, Fahadh Faasil, Rashmika Mandanna', 'Sukumar', 'Action/Crime/Thriller', 7.6, 95],
  ['Pushpa 2: The Rule', 2024, 'Allu Arjun, Rashmika Mandanna, Fahadh Faasil', 'Sukumar', 'Action/Crime/Drama', 6.4, 97],
  ['Salaar: Part 1 – Ceasefire', 2023, 'Prabhas, Prithviraj Sukumaran, Shruti Haasan', 'Prashanth Neel', 'Action/Thriller', 6.6, 90],
  ['Kalki 2898 AD', 2024, 'Prabhas, Amitabh Bachchan, Kamal Haasan, Deepika Padukone', 'Nag Ashwin', 'Sci-Fi/Mythology/Action', 7.2, 94],
  ['Devara: Part 1', 2024, 'N. T. Rama Rao Jr., Saif Ali Khan, Janhvi Kapoor', 'Koratala Siva', 'Action/Drama', 6.1, 85],
  ['Magadheera', 2009, 'Ram Charan, Kajal Aggarwal, Dev Gill', 'S. S. Rajamouli', 'Fantasy/Action/Romance', 7.7, 92],
  ['Eega', 2012, 'Nani, Sudeep, Samantha Ruth Prabhu', 'S. S. Rajamouli', 'Fantasy/Thriller', 7.7, 88],
  ['Hanu-Man', 2024, 'Teja Sajja, Amritha Aiyer, Varalaxmi Sarathkumar', 'Prasanth Varma', 'Superhero/Fantasy/Action', 7.8, 86],
  ['Sye Raa Narasimha Reddy', 2019, 'Chiranjeevi, Amitabh Bachchan, Nayanthara', 'Surender Reddy', 'Period/Action/Biopic', 7.0, 76],

  // ---------- Mahesh Babu ----------
  ['Pokiri', 2006, 'Mahesh Babu, Ileana D\'Cruz, Prakash Raj', 'Puri Jagannadh', 'Action/Crime', 8.0, 93],
  ['Okkadu', 2003, 'Mahesh Babu, Bhumika Chawla, Prakash Raj', 'Gunasekhar', 'Action/Romance', 8.1, 88],
  ['Athadu', 2005, 'Mahesh Babu, Trisha, Sonu Sood', 'Trivikram Srinivas', 'Action/Thriller/Family', 8.2, 90],
  ['Khaleja', 2010, 'Mahesh Babu, Anushka Shetty', 'Trivikram Srinivas', 'Action/Comedy/Fantasy', 7.5, 80],
  ['Dookudu', 2011, 'Mahesh Babu, Samantha Ruth Prabhu, Prakash Raj', 'Srinu Vaitla', 'Action/Comedy', 7.4, 88],
  ['Businessman', 2012, 'Mahesh Babu, Kajal Aggarwal', 'Puri Jagannadh', 'Crime/Action', 7.1, 82],
  ['Srimanthudu', 2015, 'Mahesh Babu, Shruti Haasan, Jagapathi Babu', 'Koratala Siva', 'Drama/Action', 7.5, 87],
  ['Bharat Ane Nenu', 2018, 'Mahesh Babu, Kiara Advani, Prakash Raj', 'Koratala Siva', 'Political/Drama', 7.4, 84],
  ['Maharshi', 2019, 'Mahesh Babu, Pooja Hegde, Allari Naresh', 'Vamshi Paidipally', 'Drama/Family', 7.2, 80],
  ['Guntur Kaaram', 2024, 'Mahesh Babu, Sreeleela, Meenakshi Chaudhary', 'Trivikram Srinivas', 'Action/Family/Drama', 5.6, 72],
  ['Sarileru Neekevvaru', 2020, 'Mahesh Babu, Rashmika Mandanna, Vijayashanti', 'Anil Ravipudi', 'Action/Comedy', 6.1, 80],
  ['Murari', 2001, 'Mahesh Babu, Sonali Bendre', 'Krishna Vamsi', 'Family/Drama/Mythology', 7.9, 70],
  ['Seethamma Vakitlo Sirimalle Chettu', 2013, 'Venkatesh, Mahesh Babu, Samantha Ruth Prabhu, Anjali', 'Srikanth Addala', 'Family/Drama', 7.3, 78],
  ['1: Nenokkadine', 2014, 'Mahesh Babu, Kriti Sanon', 'Sukumar', 'Thriller/Mystery', 7.5, 70],

  // ---------- Pawan Kalyan ----------
  ['Thammudu', 1999, 'Pawan Kalyan, Preeti Jhangiani', 'P. A. Arun Prasad', 'Sports/Drama', 7.6, 75],
  ['Kushi', 2001, 'Pawan Kalyan, Bhumika Chawla', 'S. J. Suryah', 'Romance/Comedy', 7.7, 82],
  ['Jalsa', 2008, 'Pawan Kalyan, Ileana D\'Cruz, Parvati Melton', 'Trivikram Srinivas', 'Action/Comedy', 7.3, 80],
  ['Gabbar Singh', 2012, 'Pawan Kalyan, Shruti Haasan', 'Harish Shankar', 'Action/Comedy', 7.0, 88],
  ['Attarintiki Daredi', 2013, 'Pawan Kalyan, Samantha Ruth Prabhu, Pranitha Subhash', 'Trivikram Srinivas', 'Family/Comedy/Action', 7.3, 90],
  ['Vakeel Saab', 2021, 'Pawan Kalyan, Nivetha Thomas, Anjali, Prakash Raj', 'Venu Sriram', 'Legal/Drama', 6.9, 75],
  ['Bheemla Nayak', 2022, 'Pawan Kalyan, Rana Daggubati, Nithya Menen', 'Saagar K. Chandra', 'Action/Drama', 6.8, 80],
  ['They Call Him OG', 2025, 'Pawan Kalyan, Emraan Hashmi, Priyanka Mohan', 'Sujeeth', 'Action/Crime', 6.6, 85],
  ['Tholi Prema', 1998, 'Pawan Kalyan, Keerthi Reddy', 'A. Karunakaran', 'Romance/Drama', 7.9, 72],
  ['Badri', 2000, 'Pawan Kalyan, Ameesha Patel, Renu Desai', 'Puri Jagannadh', 'Romance/Action', 7.0, 68],
  ['Gopala Gopala', 2015, 'Venkatesh, Pawan Kalyan, Shriya Saran', 'Kishore Kumar Pardasani', 'Comedy/Drama/Mythology', 7.5, 72],

  // ---------- Allu Arjun ----------
  ['Arya', 2004, 'Allu Arjun, Anuradha Mehta, Siva Balaji', 'Sukumar', 'Romance/Comedy', 7.9, 85],
  ['Arya 2', 2009, 'Allu Arjun, Kajal Aggarwal, Navdeep', 'Sukumar', 'Romance/Action', 7.6, 78],
  ['Vedam', 2010, 'Allu Arjun, Anushka Shetty, Manoj Manchu', 'Krish Jagarlamudi', 'Drama/Anthology', 8.0, 70],
  ['Julayi', 2012, 'Allu Arjun, Ileana D\'Cruz, Sonu Sood', 'Trivikram Srinivas', 'Action/Comedy/Thriller', 7.4, 78],
  ['Race Gurram', 2014, 'Allu Arjun, Shruti Haasan, Ravi Kishan', 'Surender Reddy', 'Action/Comedy', 7.2, 84],
  ['Sarrainodu', 2016, 'Allu Arjun, Rakul Preet Singh, Aadhi Pinisetty', 'Boyapati Srinu', 'Action', 6.4, 80],
  ['Ala Vaikunthapurramuloo', 2020, 'Allu Arjun, Pooja Hegde, Tabu', 'Trivikram Srinivas', 'Family/Comedy/Action', 7.3, 92],
  ['Desamuduru', 2007, 'Allu Arjun, Hansika Motwani', 'Puri Jagannadh', 'Action/Romance', 6.6, 70],
  ['Parugu', 2008, 'Allu Arjun, Sheela, Prakash Raj', 'Bhaskar', 'Romance/Drama', 7.4, 68],

  // ---------- Jr NTR ----------
  ['Simhadri', 2003, 'N. T. Rama Rao Jr., Bhumika Chawla, Ankitha', 'S. S. Rajamouli', 'Action/Drama', 7.5, 82],
  ['Yamadonga', 2007, 'N. T. Rama Rao Jr., Priyamani, Mamta Mohandas, Mohan Babu', 'S. S. Rajamouli', 'Fantasy/Comedy/Mythology', 7.3, 80],
  ['Brindavanam', 2010, 'N. T. Rama Rao Jr., Samantha Ruth Prabhu, Kajal Aggarwal', 'Vamshi Paidipally', 'Family/Romance/Comedy', 6.9, 72],
  ['Temper', 2015, 'N. T. Rama Rao Jr., Kajal Aggarwal, Prakash Raj', 'Puri Jagannadh', 'Action/Crime/Drama', 7.5, 82],
  ['Nannaku Prematho', 2016, 'N. T. Rama Rao Jr., Rakul Preet Singh, Jagapathi Babu', 'Sukumar', 'Thriller/Family/Action', 7.5, 80],
  ['Janatha Garage', 2016, 'N. T. Rama Rao Jr., Mohanlal, Samantha Ruth Prabhu', 'Koratala Siva', 'Action/Drama', 7.2, 84],
  ['Aravinda Sametha Veera Raghava', 2018, 'N. T. Rama Rao Jr., Pooja Hegde, Jagapathi Babu', 'Trivikram Srinivas', 'Action/Drama', 7.2, 82],
  ['Student No. 1', 2001, 'N. T. Rama Rao Jr., Gajala', 'S. S. Rajamouli', 'Action/Romance', 7.0, 68],
  ['Aadi', 2002, 'N. T. Rama Rao Jr., Keerthi Chawla', 'V. V. Vinayak', 'Action/Drama', 7.0, 70],
  ['Jai Lava Kusa', 2017, 'N. T. Rama Rao Jr., Raashii Khanna, Nivetha Thomas', 'K. S. Ravindra', 'Action/Drama/Thriller', 6.9, 76],

  // ---------- Ram Charan ----------
  ['Chirutha', 2007, 'Ram Charan, Neha Sharma', 'Puri Jagannadh', 'Action/Romance', 6.3, 66],
  ['Racha', 2012, 'Ram Charan, Tamannaah', 'Sampath Nandi', 'Action', 5.9, 68],
  ['Naayak', 2013, 'Ram Charan, Kajal Aggarwal, Amala Paul', 'V. V. Vinayak', 'Action/Comedy', 5.8, 70],
  ['Dhruva', 2016, 'Ram Charan, Arvind Swamy, Rakul Preet Singh', 'Surender Reddy', 'Thriller/Action/Crime', 7.4, 78],
  ['Rangasthalam', 2018, 'Ram Charan, Samantha Ruth Prabhu, Aadhi Pinisetty, Jagapathi Babu', 'Sukumar', 'Period/Action/Drama', 8.2, 92],
  ['Game Changer', 2025, 'Ram Charan, Kiara Advani, S. J. Suryah', 'S. Shankar', 'Political/Action', 5.4, 70],
  ['Orange', 2010, 'Ram Charan, Genelia D\'Souza', 'Bhaskar', 'Romance/Drama', 7.1, 65],
  ['Yevadu', 2014, 'Ram Charan, Allu Arjun, Shruti Haasan, Kajal Aggarwal', 'Vamshi Paidipally', 'Action/Thriller', 6.4, 70],

  // ---------- Prabhas ----------
  ['Varsham', 2004, 'Prabhas, Trisha, Gopichand', 'Sobhan', 'Romance/Action', 7.3, 78],
  ['Chatrapathi', 2005, 'Prabhas, Shriya Saran, Bhanupriya', 'S. S. Rajamouli', 'Action/Drama', 7.3, 80],
  ['Darling', 2010, 'Prabhas, Kajal Aggarwal', 'A. Karunakaran', 'Romance/Comedy', 7.4, 74],
  ['Mr. Perfect', 2011, 'Prabhas, Kajal Aggarwal, Taapsee Pannu', 'Dasaradh', 'Romance/Family', 7.3, 75],
  ['Mirchi', 2013, 'Prabhas, Anushka Shetty, Richa Gangopadhyay', 'Koratala Siva', 'Action/Romance', 7.2, 80],
  ['Saaho', 2019, 'Prabhas, Shraddha Kapoor, Neil Nitin Mukesh', 'Sujeeth', 'Action/Thriller', 5.2, 78],
  ['Radhe Shyam', 2022, 'Prabhas, Pooja Hegde', 'Radha Krishna Kumar', 'Romance/Period', 5.6, 65],
  ['Adipurush', 2023, 'Prabhas, Saif Ali Khan, Kriti Sanon', 'Om Raut', 'Mythology/Action', 3.0, 60],
  ['Billa', 2009, 'Prabhas, Anushka Shetty, Namitha', 'Meher Ramesh', 'Action/Crime', 6.6, 65],
  ['Bujjigadu', 2008, 'Prabhas, Trisha, Mohan Babu', 'Puri Jagannadh', 'Action/Comedy', 6.6, 66],

  // ---------- Other popular / new-age ----------
  ['Arjun Reddy', 2017, 'Vijay Deverakonda, Shalini Pandey', 'Sandeep Reddy Vanga', 'Romance/Drama', 8.0, 90],
  ['Jersey', 2019, 'Nani, Shraddha Srinath', 'Gowtam Tinnanuri', 'Sports/Drama', 8.5, 85],
  ['Mahanati', 2018, 'Keerthy Suresh, Dulquer Salmaan, Samantha Ruth Prabhu', 'Nag Ashwin', 'Biopic/Drama', 8.4, 84],
  ['Manam', 2014, 'Akkineni Nageswara Rao, Nagarjuna, Naga Chaitanya, Samantha Ruth Prabhu', 'Vikram Kumar', 'Fantasy/Family/Romance', 8.0, 82],
  ['Bommarillu', 2006, 'Siddharth, Genelia D\'Souza, Prakash Raj', 'Bhaskar', 'Family/Romance/Comedy', 8.2, 86],
  ['Nuvvostanante Nenoddantana', 2005, 'Siddharth, Trisha, Srihari', 'Prabhu Deva', 'Romance/Family', 7.6, 80],
  ['Sita Ramam', 2022, 'Dulquer Salmaan, Mrunal Thakur, Rashmika Mandanna', 'Hanu Raghavapudi', 'Romance/Period/Drama', 8.5, 88],
  ['Hi Nanna', 2023, 'Nani, Mrunal Thakur, Baby Kiara Khanna', 'Shouryuv', 'Romance/Family/Drama', 8.1, 78],
  ['Dasara', 2023, 'Nani, Keerthy Suresh, Dheekshith Shetty', 'Srikanth Odela', 'Action/Drama', 7.1, 80],
  ['DJ Tillu', 2022, 'Siddhu Jonnalagadda, Neha Shetty', 'Vimal Krishna', 'Comedy/Crime', 7.2, 76],
  ['Mathu Vadalara', 2019, 'Sri Simha Koduri, Satya, Naresh Agastya', 'Ritesh Rana', 'Comedy/Thriller', 7.7, 65],
  ['Agent Sai Srinivasa Athreya', 2019, 'Naveen Polishetty, Shruti Sharma', 'Swaroop RSJ', 'Mystery/Comedy/Thriller', 8.3, 75],
  ['C/o Kancharapalem', 2018, 'Subba Rao Vepada, Radha Bessy, Karthik Rathnam', 'Venkatesh Maha', 'Drama/Romance', 8.8, 70],
  ['Fidaa', 2017, 'Varun Tej, Sai Pallavi', 'Sekhar Kammula', 'Romance/Family', 7.6, 80],
  ['Anand', 2004, 'Raja, Kamalinee Mukherjee', 'Sekhar Kammula', 'Romance/Drama', 7.9, 62],
  ['Happy Days', 2007, 'Varun Sandesh, Tamannaah, Nikhil Siddhartha', 'Sekhar Kammula', 'Drama/Romance/Comedy', 7.9, 80],
  ['Oye!', 2009, 'Siddharth, Shamili', 'Anand Ranga', 'Romance/Drama', 7.2, 60],
  ['Ee Nagaraniki Emaindi', 2018, 'Vishwak Sen, Sushanth Reddy, Abhinav Gomatam', 'Tharun Bhascker', 'Comedy/Drama', 8.1, 72],
  ['Pellichoopulu', 2016, 'Vijay Deverakonda, Ritu Varma, Priyadarshi', 'Tharun Bhascker', 'Romance/Comedy', 8.2, 76],
  ['Majili', 2019, 'Naga Chaitanya, Samantha Ruth Prabhu, Divyansha Kaushik', 'Shiva Nirvana', 'Romance/Sports/Drama', 7.3, 74],
  ['Geetha Govindam', 2018, 'Vijay Deverakonda, Rashmika Mandanna', 'Parasuram', 'Romance/Comedy', 7.6, 85],

  // ---------- Golden-era classics ----------
  ['Mayabazar', 1957, 'N. T. Rama Rao, Akkineni Nageswara Rao, Savitri, S. V. Ranga Rao', 'K. V. Reddy', 'Mythology/Fantasy/Comedy', 8.9, 85],
  ['Missamma', 1955, 'N. T. Rama Rao, Akkineni Nageswara Rao, Savitri, Jamuna', 'L. V. Prasad', 'Comedy/Romance', 8.3, 65],
  ['Devadasu', 1953, 'Akkineni Nageswara Rao, Savitri', 'Vedantam Raghavayya', 'Romance/Drama', 8.0, 60],
  ['Gundamma Katha', 1962, 'N. T. Rama Rao, Akkineni Nageswara Rao, Savitri, Jamuna', 'Kamalakara Kameswara Rao', 'Comedy/Family', 8.4, 70],
  ['Lava Kusa', 1963, 'N. T. Rama Rao, Anjali Devi', 'C. Pullaiah, C. S. Rao', 'Mythology/Drama', 8.0, 65],
  ['Daana Veera Soora Karna', 1977, 'N. T. Rama Rao, Nandamuri Balakrishna, Nandamuri Harikrishna', 'N. T. Rama Rao', 'Mythology/Epic', 8.1, 65],
  ['Muthyala Muggu', 1975, 'Sridhar, Sangeeta, Rao Gopal Rao', 'Bapu', 'Family/Drama', 8.1, 55],
  ['Sankarabharanam', 1980, 'J. V. Somayajulu, Manju Bhargavi', 'K. Viswanath', 'Musical/Drama', 8.8, 80],
  ['Sagara Sangamam', 1983, 'Kamal Haasan, Jaya Prada', 'K. Viswanath', 'Musical/Drama', 8.7, 80],
  ['Swathi Muthyam', 1986, 'Kamal Haasan, Raadhika', 'K. Viswanath', 'Drama/Family', 8.6, 72],
  ['Swayam Krushi', 1987, 'Chiranjeevi, Vijayashanti', 'K. Viswanath', 'Drama', 8.1, 62],
  ['Khaidi', 1983, 'Chiranjeevi, Madhavi, Sumalatha', 'A. Kodandarami Reddy', 'Action/Drama', 7.6, 70],
  ['Chantabbai', 1986, 'Chiranjeevi, Suhasini', 'Jandhyala', 'Comedy/Mystery', 7.6, 55],
  ['Ahana Pellanta', 1987, 'Rajendra Prasad, Rajani, Kota Srinivasa Rao', 'Jandhyala', 'Comedy', 8.1, 62],

  // ---------- 80s–90s mass & cult ----------
  ['Siva', 1989, 'Nagarjuna, Amala, Raghuvaran', 'Ram Gopal Varma', 'Action/Crime', 8.3, 82],
  ['Geethanjali', 1989, 'Nagarjuna, Girija Shettar', 'Mani Ratnam', 'Romance/Drama', 8.3, 72],
  ['Jagadeka Veerudu Athiloka Sundari', 1990, 'Chiranjeevi, Sridevi', 'K. Raghavendra Rao', 'Fantasy/Romance/Adventure', 7.8, 82],
  ['Aditya 369', 1991, 'Nandamuri Balakrishna, Mohini', 'Singeetam Srinivasa Rao', 'Sci-Fi/Adventure/Period', 7.9, 74],
  ['Gang Leader', 1991, 'Chiranjeevi, Vijayashanti', 'Vijaya Bapineedu', 'Action/Drama', 7.6, 75],
  ['Kshana Kshanam', 1991, 'Venkatesh, Sridevi, Paresh Rawal', 'Ram Gopal Varma', 'Thriller/Adventure', 7.8, 65],
  ['Gharana Mogudu', 1992, 'Chiranjeevi, Nagma, Vani Viswanath', 'K. Raghavendra Rao', 'Comedy/Action/Family', 7.3, 72],
  ['Appula Appa Rao', 1992, 'Rajendra Prasad, Shobana', 'E. V. V. Satyanarayana', 'Comedy', 7.5, 55],
  ['Money', 1993, 'J. D. Chakravarthy, Jayasudha, Brahmanandam, Paresh Rawal', 'Siva Nageswara Rao', 'Comedy/Crime', 7.9, 55],
  ['Hello Brother', 1994, 'Nagarjuna, Ramya Krishna, Soundarya', 'E. V. V. Satyanarayana', 'Comedy/Action', 7.5, 65],
  ['Yamaleela', 1994, 'Ali, Indraja, Kaikala Satyanarayana', 'S. V. Krishna Reddy', 'Fantasy/Comedy', 7.5, 66],
  ['Gulabi', 1995, 'J. D. Chakravarthy, Maheswari', 'Krishna Vamsi', 'Romance/Thriller', 7.6, 58],
  ['Peddarayudu', 1995, 'Mohan Babu, Rajinikanth, Soundarya', 'Ravi Raja Pinisetty', 'Family/Drama', 7.4, 66],
  ['Ninne Pelladata', 1996, 'Nagarjuna, Tabu', 'Krishna Vamsi', 'Romance/Family', 7.6, 70],
  ['Pelli Sandadi', 1996, 'Srikanth, Ravali, Deepti Bhatnagar', 'K. Raghavendra Rao', 'Romance/Musical', 7.0, 60],
  ['Annamayya', 1997, 'Nagarjuna, Ramya Krishna, Kasthuri', 'K. Raghavendra Rao', 'Biopic/Devotional/Musical', 8.1, 70],
  ['Preminchukundam Raa', 1997, 'Venkatesh, Anjala Zaveri', 'Jayanth C. Paranjee', 'Romance/Action', 7.3, 62],
  ['Sindhooram', 1997, 'Ravi Teja, Brahmaji, Sanghavi', 'Krishna Vamsi', 'Drama/Political', 8.0, 52],
  ['Antahpuram', 1998, 'Soundarya, Sai Kumar, Prakash Raj', 'Krishna Vamsi', 'Drama/Thriller', 8.1, 58],
  ['Chudalani Vundi', 1998, 'Chiranjeevi, Soundarya, Anjala Zaveri', 'Gunasekhar', 'Action/Drama', 7.3, 68],
  ['Samarasimha Reddy', 1999, 'Nandamuri Balakrishna, Simran, Anjala Zaveri', 'B. Gopal', 'Action/Drama', 7.0, 75],
  ['Bobbili Raja', 1990, 'Venkatesh, Divya Bharti', 'B. Gopal', 'Action/Romance/Comedy', 7.3, 60],

  // ---------- 2000s romance & mass ----------
  ['Nuvve Kavali', 2000, 'Tarun, Richa Pallod', 'K. Vijaya Bhaskar', 'Romance/Drama', 7.9, 70],
  ['Chitram', 2000, 'Uday Kiran, Reema Sen', 'Teja', 'Romance/Comedy', 7.3, 58],
  ['Kalisundam Raa', 2000, 'Venkatesh, Simran', 'Udayasankar', 'Family/Drama', 7.2, 65],
  ['Nuvvu Naaku Nachav', 2001, 'Venkatesh, Aarthi Agarwal, Prakash Raj', 'K. Vijaya Bhaskar', 'Comedy/Romance/Family', 8.3, 82],
  ['Nuvvu Nenu', 2001, 'Uday Kiran, Anita Hassanandani', 'Teja', 'Romance/Drama', 7.5, 66],
  ['Manasantha Nuvve', 2001, 'Uday Kiran, Reema Sen', 'V. N. Aditya', 'Romance/Drama', 7.6, 64],
  ['Narasimha Naidu', 2001, 'Nandamuri Balakrishna, Simran, Preeti Jhangiani', 'B. Gopal', 'Action/Drama', 6.4, 72],
  ['Indra', 2002, 'Chiranjeevi, Sonali Bendre, Aarthi Agarwal', 'B. Gopal', 'Action/Drama', 7.0, 85],
  ['Manmadhudu', 2002, 'Nagarjuna, Sonali Bendre, Anshu', 'K. Vijaya Bhaskar', 'Romance/Comedy', 8.1, 80],
  ['Santosham', 2002, 'Nagarjuna, Shriya Saran, Gracy Singh', 'Dasaradh', 'Romance/Family', 7.2, 65],
  ['Nuvve Nuvve', 2002, 'Tarun, Shriya Saran, Prakash Raj', 'Trivikram Srinivas', 'Romance/Comedy', 8.0, 68],
  ['Jayam', 2002, 'Nithiin, Sadha, Gopichand', 'Teja', 'Romance/Action', 7.2, 60],
  ['Idiot', 2002, 'Ravi Teja, Rakshita', 'Puri Jagannadh', 'Romance/Action', 7.4, 72],
  ['Aithe', 2003, 'Sashank, Sindhu Tolani, Abhishek', 'Chandra Sekhar Yeleti', 'Crime/Thriller', 8.0, 52],
  ['Tagore', 2003, 'Chiranjeevi, Shriya Saran, Jyothika', 'V. V. Vinayak', 'Action/Drama', 7.3, 75],
  ['Amma Nanna O Tamila Ammayi', 2003, 'Ravi Teja, Asin, Prakash Raj', 'Puri Jagannadh', 'Sports/Family/Drama', 7.6, 68],
  ['Shankar Dada M.B.B.S.', 2004, 'Chiranjeevi, Sonali Bendre, Srikanth', 'Jayanth C. Paranjee', 'Comedy/Drama', 7.4, 75],
  ['Malliswari', 2004, 'Venkatesh, Katrina Kaif', 'K. Vijaya Bhaskar', 'Comedy/Romance', 8.0, 78],
  ['Mass', 2004, 'Nagarjuna, Jyothika, Charmy Kaur', 'Raghava Lawrence', 'Action', 6.6, 62],
  ['Athanokkade', 2005, 'Kalyan Ram, Sindhu Tolani', 'Surender Reddy', 'Action/Thriller', 7.4, 52],
  ['Anukokunda Oka Roju', 2005, 'Charmy Kaur, Jagapathi Babu', 'Chandra Sekhar Yeleti', 'Mystery/Thriller', 7.9, 55],
  ['Bhadra', 2005, 'Ravi Teja, Meera Jasmine', 'Boyapati Srinu', 'Action/Drama', 7.0, 64],
  ['Vikramarkudu', 2006, 'Ravi Teja, Anushka Shetty', 'S. S. Rajamouli', 'Action/Comedy', 7.7, 80],
  ['Aadavari Matalaku Arthale Verule', 2007, 'Venkatesh, Trisha, Kota Srinivasa Rao', 'Selvaraghavan', 'Romance/Family', 7.8, 68],
  ['Ashta Chamma', 2008, 'Nani, Colors Swathi, Srinivas Avasarala', 'Mohana Krishna Indraganti', 'Comedy/Romance', 7.8, 60],
  ['Gamyam', 2008, 'Sharwanand, Allari Naresh, Kamalinee Mukherjee', 'Krish Jagarlamudi', 'Drama/Adventure', 8.3, 66],
  ['Kotha Bangaru Lokam', 2008, 'Varun Sandesh, Shweta Basu Prasad', 'Srikanth Addala', 'Romance/Drama', 7.2, 66],
  ['Kick', 2009, 'Ravi Teja, Ileana D\'Cruz, Shaam', 'Surender Reddy', 'Action/Comedy/Thriller', 7.3, 78],
  ['Arundhati', 2009, 'Anushka Shetty, Sonu Sood', 'Kodi Ramakrishna', 'Horror/Fantasy', 7.4, 82],
  ['Prasthanam', 2010, 'Sharwanand, Sai Kumar, Sundeep Kishan', 'Deva Katta', 'Political/Drama', 8.0, 55],
  ['Leader', 2010, 'Rana Daggubati, Richa Gangopadhyay, Priya Anand', 'Sekhar Kammula', 'Political/Drama', 7.9, 62],
  ['Ye Maaya Chesave', 2010, 'Naga Chaitanya, Samantha Ruth Prabhu', 'Gautham Vasudev Menon', 'Romance/Drama', 7.7, 78],
  ['Rakta Charitra', 2010, 'Vivek Oberoi, Abhimanyu Singh, Shatrughan Sinha', 'Ram Gopal Varma', 'Crime/Biopic/Action', 7.4, 60],
  ['100% Love', 2011, 'Naga Chaitanya, Tamannaah', 'Sukumar', 'Romance/Comedy', 7.4, 70],
  ['Ala Modalaindi', 2011, 'Nani, Nithya Menen', 'B. V. Nandini Reddy', 'Romance/Comedy', 7.5, 62],
  ['Mirapakaay', 2011, 'Ravi Teja, Richa Gangopadhyay, Deeksha Seth', 'Harish Shankar', 'Action/Comedy', 6.4, 62],
  ['Krishnam Vande Jagadgurum', 2012, 'Rana Daggubati, Nayanthara', 'Krish Jagarlamudi', 'Drama/Action', 7.3, 55],

  // ---------- 2013–2019 ----------
  ['Uyyala Jampala', 2013, 'Raj Tarun, Avika Gor', 'Virinchi Varma', 'Romance/Comedy', 7.4, 52],
  ['Prema Katha Chitram', 2013, 'Sudheer Babu, Nanditha Raj', 'J. Prabhakar Reddy', 'Horror/Comedy', 7.2, 55],
  ['Drushyam', 2014, 'Venkatesh, Meena, Nadhiya', 'Sripriya', 'Thriller/Crime/Family', 7.9, 74],
  ['Legend', 2014, 'Nandamuri Balakrishna, Jagapathi Babu, Sonal Chauhan', 'Boyapati Srinu', 'Action', 6.5, 72],
  ['Karthikeya', 2014, 'Nikhil Siddhartha, Swathi Reddy', 'Chandoo Mondeti', 'Mystery/Thriller', 7.4, 62],
  ['Bhale Bhale Magadivoy', 2015, 'Nani, Lavanya Tripathi', 'Maruthi', 'Comedy/Romance', 7.4, 72],
  ['Kumari 21F', 2015, 'Raj Tarun, Hebah Patel', 'Palnati Surya Pratap', 'Romance/Drama', 7.2, 62],
  ['Kanche', 2015, 'Varun Tej, Pragya Jaiswal', 'Krish Jagarlamudi', 'War/Period/Romance', 7.5, 58],
  ['Pataas', 2015, 'Kalyan Ram, Shruti Sodhi', 'Anil Ravipudi', 'Action/Comedy', 6.8, 60],
  ['Bhale Manchi Roju', 2015, 'Sudheer Babu, Wamiqa Gabbi', 'Sriram Adittya', 'Comedy/Crime/Thriller', 7.4, 50],
  ['Rudhramadevi', 2015, 'Anushka Shetty, Allu Arjun, Rana Daggubati', 'Gunasekhar', 'Period/Biopic/Action', 6.3, 62],
  ['Kshanam', 2016, 'Adivi Sesh, Adah Sharma', 'Ravikanth Perepu', 'Mystery/Thriller', 7.9, 66],
  ['Oopiri', 2016, 'Nagarjuna, Karthi, Tamannaah', 'Vamshi Paidipally', 'Drama/Comedy', 8.0, 74],
  ['Soggade Chinni Nayana', 2016, 'Nagarjuna, Ramya Krishna, Lavanya Tripathi', 'Kalyan Krishna Kurasala', 'Fantasy/Comedy/Family', 6.8, 68],
  ['Premam', 2016, 'Naga Chaitanya, Shruti Haasan, Anupama Parameswaran, Madonna Sebastian', 'Chandoo Mondeti', 'Romance/Comedy', 7.2, 64],
  ['Khaidi No. 150', 2017, 'Chiranjeevi, Kajal Aggarwal', 'V. V. Vinayak', 'Action/Drama', 6.0, 74],
  ['Gautamiputra Satakarni', 2017, 'Nandamuri Balakrishna, Shriya Saran, Hema Malini', 'Krish Jagarlamudi', 'Period/Biopic/Action', 7.3, 66],
  ['Ghazi', 2017, 'Rana Daggubati, Taapsee Pannu, Kay Kay Menon', 'Sankalp Reddy', 'War/Thriller', 7.6, 64],
  ['Ninnu Kori', 2017, 'Nani, Nivetha Thomas, Aadhi Pinisetty', 'Shiva Nirvana', 'Romance/Drama', 7.4, 66],
  ['Nenu Local', 2017, 'Nani, Keerthy Suresh', 'Trinadha Rao Nakkina', 'Romance/Comedy', 6.7, 66],
  ['Awe!', 2018, 'Kajal Aggarwal, Nithya Menen, Regina Cassandra', 'Prasanth Varma', 'Fantasy/Thriller/Anthology', 7.7, 58],
  ['Goodachari', 2018, 'Adivi Sesh, Sobhita Dhulipala, Prakash Raj', 'Sashi Kiran Tikka', 'Spy/Action/Thriller', 7.6, 72],
  ['Bhaagamathie', 2018, 'Anushka Shetty, Unni Mukundan, Jayaram', 'G. Ashok', 'Horror/Thriller', 6.4, 64],
  ['Taxiwaala', 2018, 'Vijay Deverakonda, Priyanka Jawalkar', 'Rahul Sankrityan', 'Horror/Comedy', 7.0, 65],
  ['Sammohanam', 2018, 'Sudheer Babu, Aditi Rao Hydari', 'Mohana Krishna Indraganti', 'Romance/Comedy', 7.4, 52],
  ['F2: Fun and Frustration', 2019, 'Venkatesh, Varun Tej, Tamannaah, Mehreen Pirzada', 'Anil Ravipudi', 'Comedy/Family', 6.5, 76],
  ['Dear Comrade', 2019, 'Vijay Deverakonda, Rashmika Mandanna', 'Bharat Kamma', 'Romance/Sports/Drama', 7.2, 70],
  ['Evaru', 2019, 'Adivi Sesh, Regina Cassandra, Naveen Chandra', 'Venkat Ramji', 'Mystery/Thriller', 8.0, 66],
  ['Brochevarevarura', 2019, 'Sree Vishnu, Nivetha Thomas, Satyadev', 'Vivek Athreya', 'Comedy/Crime/Thriller', 8.0, 64],
  ['Mallesham', 2019, 'Priyadarshi, Ananya Nagalla', 'Raj Rachakonda', 'Biopic/Drama', 8.3, 55],

  // ---------- 2020s ----------
  ['HIT: The First Case', 2020, 'Vishwak Sen, Ruhani Sharma', 'Sailesh Kolanu', 'Crime/Thriller/Mystery', 7.5, 66],
  ['Krack', 2021, 'Ravi Teja, Shruti Haasan, Samuthirakani', 'Gopichand Malineni', 'Action/Crime', 6.8, 70],
  ['Uppena', 2021, 'Panja Vaisshnav Tej, Krithi Shetty, Vijay Sethupathi', 'Buchi Babu Sana', 'Romance/Drama', 6.7, 72],
  ['Jathi Ratnalu', 2021, 'Naveen Polishetty, Priyadarshi, Rahul Ramakrishna, Faria Abdullah', 'Anudeep K. V.', 'Comedy', 7.6, 76],
  ['Love Story', 2021, 'Naga Chaitanya, Sai Pallavi', 'Sekhar Kammula', 'Romance/Drama', 6.8, 72],
  ['Akhanda', 2021, 'Nandamuri Balakrishna, Pragya Jaiswal, Srikanth', 'Boyapati Srinu', 'Action/Mythology', 6.6, 80],
  ['Shyam Singha Roy', 2021, 'Nani, Sai Pallavi, Krithi Shetty', 'Rahul Sankrityan', 'Period/Romance/Fantasy', 7.6, 72],
  ['Major', 2022, 'Adivi Sesh, Saiee Manjrekar, Sobhita Dhulipala', 'Sashi Kiran Tikka', 'Biopic/War/Action', 8.2, 80],
  ['Karthikeya 2', 2022, 'Nikhil Siddhartha, Anupama Parameswaran, Anupam Kher', 'Chandoo Mondeti', 'Mystery/Adventure/Mythology', 7.7, 80],
  ['Bimbisara', 2022, 'Kalyan Ram, Catherine Tresa, Samyuktha Menon', 'Mallidi Vassishta', 'Fantasy/Period/Action', 6.9, 66],
  ['Virata Parvam', 2022, 'Rana Daggubati, Sai Pallavi', 'Venu Udugula', 'Period/Romance/Political', 7.4, 55],
  ['HIT: The Second Case', 2022, 'Adivi Sesh, Meenakshi Chaudhary', 'Sailesh Kolanu', 'Crime/Thriller/Mystery', 7.1, 66],
  ['Dhamaka', 2022, 'Ravi Teja, Sreeleela', 'Trinadha Rao Nakkina', 'Action/Comedy', 5.6, 62],
  ['Waltair Veerayya', 2023, 'Chiranjeevi, Ravi Teja, Shruti Haasan', 'Bobby Kolli', 'Action/Comedy', 5.6, 72],
  ['Veera Simha Reddy', 2023, 'Nandamuri Balakrishna, Shruti Haasan, Varalaxmi Sarathkumar', 'Gopichand Malineni', 'Action/Drama', 5.5, 65],
  ['Balagam', 2023, 'Priyadarshi, Kavya Kalyanram, Sudhakar Reddy', 'Venu Yeldandi', 'Family/Drama', 8.2, 74],
  ['Baby', 2023, 'Anand Deverakonda, Vaishnavi Chaitanya, Viraj Ashwin', 'Sai Rajesh', 'Romance/Drama', 7.2, 72],
  ['Miss Shetty Mr Polishetty', 2023, 'Anushka Shetty, Naveen Polishetty', 'Mahesh Babu P.', 'Comedy/Romance', 7.2, 62],
  ['Bhagavanth Kesari', 2023, 'Nandamuri Balakrishna, Kajal Aggarwal, Sreeleela', 'Anil Ravipudi', 'Action/Drama/Family', 6.9, 72],
  ['Tillu Square', 2024, 'Siddhu Jonnalagadda, Anupama Parameswaran', 'Mallik Ram', 'Comedy/Crime', 6.9, 72],
  ['Committee Kurrollu', 2024, 'Sandeep Saroj, Yashwanth Pendyala, Eswar Rachiraju', 'Yadhu Vamsi', 'Drama/Comedy', 7.5, 55],
  ['Saripodhaa Sanivaaram', 2024, 'Nani, S. J. Suryah, Priyanka Mohan', 'Vivek Athreya', 'Action/Thriller', 7.6, 75],
  ['Mathu Vadalara 2', 2024, 'Sri Simha Koduri, Satya, Faria Abdullah', 'Ritesh Rana', 'Comedy/Thriller', 7.3, 62],
  ['Lucky Baskhar', 2024, 'Dulquer Salmaan, Meenakshi Chaudhary', 'Venky Atluri', 'Crime/Drama/Thriller', 8.0, 82],
  ['Ka', 2024, 'Kiran Abbavaram, Nayan Sarika, Tanvi Ram', 'Sujith, Sandeep', 'Mystery/Thriller', 7.7, 65],
  ['Daaku Maharaaj', 2025, 'Nandamuri Balakrishna, Bobby Deol, Pragya Jaiswal', 'Bobby Kolli', 'Action', 6.5, 68],
  ['Sankranthiki Vasthunam', 2025, 'Venkatesh, Aishwarya Rajesh, Meenakshi Chaudhary', 'Anil Ravipudi', 'Comedy/Family/Action', 6.5, 76],
  ['Thandel', 2025, 'Naga Chaitanya, Sai Pallavi', 'Chandoo Mondeti', 'Romance/Action/Drama', 6.6, 68],
  ['HIT: The Third Case', 2025, 'Nani, Srinidhi Shetty', 'Sailesh Kolanu', 'Crime/Action/Thriller', 6.8, 70],
];

export const TIERS = [
  { key: 'mega', label: 'Mega Blockbuster', min: 10, max: 15, threshold: 86 },
  { key: 'blockbuster', label: 'Blockbuster', min: 7, max: 10, threshold: 80 },
  { key: 'superhit', label: 'Super Hit', min: 5, max: 7, threshold: 73 },
  { key: 'hit', label: 'Hit', min: 3, max: 5, threshold: 66 },
  { key: 'average', label: 'Average', min: 2, max: 3, threshold: 0 },
];
export const CULT = { key: 'cult', label: 'Underrated/Cult Classic', min: 1, max: 2 };

export function slugify(title, year) {
  return `${title}-${year}`
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

// Value score blends popularity and rating; drives tier and base price.
export function valueScore(popularity, rating) {
  return 0.7 * popularity + 0.3 * rating * 10;
}

export function classify(popularity, rating) {
  const score = valueScore(popularity, rating);
  // Low-profile films with excellent ratings are cult classics.
  if (popularity < 66 && rating >= 7.8) {
    const t = Math.min(1, (rating - 7.8) / 1.2);
    return { tier: CULT, basePrice: Math.round(CULT.min + t * (CULT.max - CULT.min)), score };
  }
  const idx = TIERS.findIndex((t) => score >= t.threshold);
  const tier = TIERS[idx];
  const upper = idx === 0 ? 100 : TIERS[idx - 1].threshold;
  const lower = tier.threshold || 50;
  const t = Math.max(0, Math.min(1, (score - lower) / (upper - lower)));
  return { tier, basePrice: Math.round(tier.min + t * (tier.max - tier.min)), score };
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const POSTERS_FILE = path.join(__dirname, 'posters.json');

function loadPosters() {
  if (!existsSync(POSTERS_FILE)) return {};
  try {
    return JSON.parse(readFileSync(POSTERS_FILE, 'utf8'));
  } catch {
    return {};
  }
}

export function buildMovies() {
  const posters = loadPosters();
  const seen = new Set();
  const out = [];
  for (const [title, year, actors, director, genres, rating, popularity] of RAW) {
    const movieId = slugify(title, year);
    const dedupeKey = title.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (seen.has(movieId) || seen.has(dedupeKey)) continue; // never add duplicates
    seen.add(movieId);
    seen.add(dedupeKey);
    const { tier, basePrice } = classify(popularity, rating);
    out.push({
      movieId,
      title,
      year,
      leadActors: actors.split(',').map((s) => s.trim()),
      director,
      genres: genres.split('/').map((s) => s.trim()),
      language: 'Telugu',
      rating,
      popularity,
      tier: tier.label,
      basePrice,
      posterUrl: posters[movieId] || null,
    });
  }
  return out;
}

export const RAW_MOVIES = RAW;
