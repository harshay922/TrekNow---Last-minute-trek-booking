import { Route, Routes } from "react-router-dom";
import ClerkAuthProvider from "@/components/auth/ClerkAuthProvider";
import Layout from "@/components/Layout";
import Admin from "@/pages/Admin";
import AuthPage from "@/pages/Auth";
import Compare from "@/pages/Compare";
import Explore from "@/pages/Explore";
import Finder from "@/pages/Finder";
import Home from "@/pages/Home";
import Legal from "@/pages/Legal";
import OrganizerPage, { OrganizerList } from "@/pages/Organizers";
import Saved from "@/pages/Saved";
import TrekDetail from "@/pages/TrekDetail";

export default function App() {
  return (
    <ClerkAuthProvider>
      <Routes>
        <Route element={<Layout />}>
          <Route path="/" element={<Home />} />
          <Route path="/explore" element={<Explore />} />
          <Route path="/finder" element={<Finder />} />
          <Route path="/trek/:id" element={<TrekDetail />} />
          <Route path="/compare" element={<Compare />} />
          <Route path="/organizers" element={<OrganizerList />} />
          <Route path="/organizers/:id" element={<OrganizerPage />} />
          <Route path="/saved" element={<Saved />} />
          <Route path="/admin" element={<Admin />} />
          <Route path="/about" element={<Legal kind="about" />} />
          <Route path="/privacy" element={<Legal kind="privacy" />} />
          <Route path="/terms" element={<Legal kind="terms" />} />
          <Route path="/sign-in/*" element={<AuthPage mode="sign-in" />} />
          <Route path="/sign-up/*" element={<AuthPage mode="sign-up" />} />
          <Route path="*" element={<Legal kind="about" />} />
        </Route>
      </Routes>
    </ClerkAuthProvider>
  );
}
