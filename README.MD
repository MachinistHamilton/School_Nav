-- Initial Node.js terminal commands for basic setup

npm create vite@latest school-navigator -- --template react-ts
-- choose OxLint option at install

cd school-navigator
npm install
npm audit fix --force

npm install three @react-three/fiber@9 @react-three/drei
npm install -D @types/three

-- test run
npm run dev