import js from '@eslint/js'
import globals from 'globals'
export default [
 {ignores:['web/**','.dotnet/**','.sdk-cache/**','**/bin/**','**/obj/**','**/StrykerOutput/**','private/**','three.min.js','.mutants-*/**']},
 {files:['**/*.mjs'],languageOptions:{globals:globals.node},rules:js.configs.recommended.rules},
 {files:['*.js'],languageOptions:{sourceType:'script',globals:{...globals.browser,navigation:'off'}},
  rules:{...js.configs.recommended.rules,'no-undef':'off','no-unused-vars':'off'}},
 {files:['calendar.test.mjs','meals.test.mjs'],languageOptions:{globals:{db:'readonly',document:'readonly',repeatsOn:'readonly'}}},
 {rules:{'no-empty':['error',{allowEmptyCatch:true}]}}
]

