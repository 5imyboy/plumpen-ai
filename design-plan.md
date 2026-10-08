# Project Overview
I want to make my own version of a local AI model. I don't have the experience or tools to make something like that from scratch, so I want to fork and customize llama.cpp. I'll make my own UI wrapper so the project feels unique, then I'll experiment with creating my own optimizations and speedups.

After that, I'll add various extra features as I see fit.

# Feature Checklist
1. [ ] UI wrapper for llama server (Plumpen)
2. [ ] Experiment with speedups and optimizations
3. [ ] Accessible via multiple devices (laptop + phone)
4. [ ] Experiment with training AI (discard if too large in scope)

## 1. UI Wrapper

### Mascot
- [x] on front page
- [x] below every message in active thread
- [x] sleeping after model is unloaded
- [x] wakes up on user input after sleep
- [x] speaks while model is outputting response
- [x] thinks while model is thinking


## 2. Multi Device Accessibility

### Mobile
 - [ ] Google Play
 - [ ] App Store

### Desktop
 - [ ] Electron?


## 3. Speedups and Optimizations

### Functional
- [ ] decide on optimal cache size
- [ ] cache fill failure (stop session, compact, delete oldest tokens)
  - [ ] behavior depends on cache size


## 4. Experimentations with Training

