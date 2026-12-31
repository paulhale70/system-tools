/**
 * Terms that count as skills when they appear in a job description. Plain data on purpose:
 * add a line to change what the scorer treats as important, then bump SCORING_VERSION.
 */
export const SKILLS: readonly string[] = `
QA|quality control|quality engineering|test plan|test case|test strategy|test automation|automation|automated testing
manual testing|regression testing|functional testing|integration testing|system testing|performance testing|load testing
exploratory testing|acceptance testing|black box|white box|unit testing|smoke testing|usability testing|compatibility testing
validation|verification|design verification|root cause|root cause analysis|failure analysis|bug tracking|defect tracking
bug report|triage|debugging|troubleshooting|reproducibility|traceability|test equipment|test fixture|test lab|test bench
hardware|firmware|embedded|electronics|schematics|soldering|oscilloscope|multimeter|logic analyzer|power supply|JTAG|UART|I2C|SPI
PCB|sensors|RF|Bluetooth|Wi-Fi|USB|PCIe|NVMe|reliability|environmental testing|calibration|LabVIEW|TestStand|MATLAB|FPGA|CAN bus
Python|Java|JavaScript|TypeScript|C++|C#|.NET|Go|Rust|Ruby|PHP|Kotlin|Swift|R|SQL|Bash|PowerShell|shell scripting|scripting|Perl
Selenium|Playwright|Cypress|Appium|pytest|JUnit|TestNG|Robot Framework|Postman|REST API|API testing|API|GraphQL|JMeter|Cucumber|BDD
Jira|Confluence|TestRail|Zephyr|Azure DevOps|Git|GitHub|GitLab|Jenkins|CICD|Docker|Kubernetes|Linux|Windows|macOS|Android|iOS
AWS|Azure|GCP|Terraform|Ansible|PostgreSQL|MySQL|MongoDB|SQLite|Redis|Kafka|Spark|Snowflake|ETL|data pipeline
Agile|Scrum|Kanban|SDLC|documentation|technical writing|requirements analysis|risk assessment|compliance|ISO 9001|ISO 13485|FDA|GMP|Six Sigma
data annotation|data labeling|annotation|labeling|data quality|data collection|data entry|data analysis|data validation|annotation guidelines
inter annotator agreement|image segmentation|bounding box|transcription|content moderation|linguistics|prompt engineering|prompt writing
model evaluation|human feedback|RLHF|LLM|NLP|ML|AI|computer vision|speech recognition|generative AI|red teaming|fact checking
Excel|Google Sheets|Tableau|Power BI|pandas|NumPy|TensorFlow|PyTorch|statistics|React|Node|HTML|CSS|Salesforce|SAP|ServiceNow
networking|TCP IP|VPN|virtualization|VMware|security|penetration testing|Active Directory|customer support|project management
stakeholder management|cross functional|communication|mentoring|automotive|aerospace|avionics|medical device|consumer electronics|gaming|robotics
`
  .split(/[|\n]/)
  .map((s) => s.trim())
  .filter(Boolean);
